import {t,english} from './locale.mjs'
import {serviceMessage} from './service-messages.mjs'
export async function request(path, body, method = body ? 'POST' : 'GET', account) {
  let response, data
  try {
    response = await fetch('/api'+path, {
      method, credentials:'same-origin', signal: AbortSignal.timeout(10000), keepalive:method==='PUT',
      headers: body ? {'Content-Type':'application/json','X-Course-Client':'1'} : account?{'X-Course-Account':account}:{},
      body:body && JSON.stringify(body),
    })
    data = await response.json()
  } catch {
    throw new Error(t('未能连接到课程服务，请检查网络后重试。','Couldn’t reach the course service. Check your connection and try again.'))
  }
  if(!response.ok&&english)data={...data,message:serviceMessage(data?.message)}
  if(!response.ok) throw Object.assign(new Error(data.message), {status:response.status,...data})
  return data
}

const uuid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(v=>v.toString(16).padStart(2,'0')).join('')
const prefix = 'learn:pending:v1:'
const key = item => prefix+item.account+':'+item.operationId

// A pending item always belongs to the user who created it. Every browser tab
// has its own operation IDs, so a second tab cannot overwrite an offline save.
export class ProgressStore {
  constructor(api=request, storage) {
    this.api=api
    try { this.storage=storage??window.localStorage } catch {}
    this.listeners=new Set()
    this.pending=new Map()
    this.state={user:null,rows:{},playback:{},ready:false,status:'loading',message:''}
    this.confirmed={}
    this.generation=0
    this.retryCount=0
  }
  subscribe = listener => { this.listeners.add(listener); return ()=>this.listeners.delete(listener) }
  snapshot = () => this.state
  update(values) {
    this.state={...this.state,...values}
    this.listeners.forEach(fn=>fn())
  }
  remember(item) {
    this.pending.set(key(item),item)
    try { this.storage.setItem(key(item),JSON.stringify(item)) }
    catch { this.memoryOnly=true }
  }
  readPending(uid) {
    try {
      for(let i=0;i<this.storage.length;i++) {
        const k=this.storage.key(i)
        if(!k?.startsWith(prefix+uid+':'))continue
        try {
          const item=JSON.parse(this.storage.getItem(k))
          if(item.account===uid && k===key(item) && !this.pending.has(k)) this.pending.set(k,item)
        } catch {}
      }
    } catch {}
    // The Storage API does not guarantee key enumeration in insertion order.
    // Restore predecessor operations before coalesced seeks after a reload.
    const items=[...this.pending.values()].filter(i=>i.account===uid)
      .sort((a,b)=>a.time-b.time || a.expectedVersion-b.expectedVersion)
    for(const item of items) {
      this.pending.delete(key(item))
      this.pending.set(key(item),item)
    }
    return items
  }
  forget(item) {
    this.pending.delete(key(item))
    try {this.storage.removeItem(key(item))}catch{}
  }
  // Overlay unsent positions so navigating back (also offline) resumes instantly.
  playbackFor(uid) {
    const playback={...this.confirmed}
    for(const op of this.pending.values()) {
      if(op.account!==uid || !op.video)continue
      const prior=playback[op.video]
      playback[op.video]={video:op.video,lesson:op.lesson,positionMs:op.positionMs,ended:op.ended,
        completed:op.ended||!!prior?.completed,version:prior?.version||0,updated:op.time,pending:true}
    }
    return playback
  }
  acceptVideo(item,record,conflict=false) {
    const id=item.video
    this.forget(item)
    // A different device won the version check. A queued successor depends on
    // this exact operation, so it must not be rebased onto the other device.
    const remote=conflict || record.version!==item.expectedVersion+1
    if(remote) {
      const discarded=new Set([item.operationId])
      for(const later of this.pending.values()){
        if(later.account===item.account && later.video===id && discarded.has(later.after)){
          discarded.add(later.operationId)
          this.forget(later)
        }
      }
    }
    if((this.confirmed[id]?.version??0)<=record.version)this.confirmed[id]={...record,remote}
    this.update({playback:this.playbackFor(item.account)})
  }
  async refresh() {
    const seq=this.generation
    if(this.refreshing===seq || this.sending===seq)return
    this.refreshing=seq
    try {
      const {user}=await this.api('/me')
      if(seq!==this.generation)return
      if(!user) {
        const expired=!!this.state.user
        this.confirmed={}
        this.update({user:null,ready:true,rows:{},playback:{},status:expired?'expired':'guest',message:expired?t('登录已过期，请重新登录以同步进度。','Your session expired. Sign in again to sync progress.'):''})
        return
      }
      if(this.state.user?.id!==user.id) {
        this.confirmed={}
        this.update({user,rows:{},playback:{},ready:false,status:'loading',message:''})
      }
      const data=await this.api('/progress')
      if(seq!==this.generation)return
      if(data.account!==user.id) return this.expire()
      const rows={...this.state.rows}
      for(const row of data.records) if((rows[row.lesson]?.version??0)<row.version)rows[row.lesson]=row
      for(const video of data.playback||[]) {
        if((this.confirmed[video.video]?.version??0)<video.version)this.confirmed[video.video]={...video,remote:true}
      }
      const pending=this.readPending(user.id)
      this.update({ready:true,user,rows,playback:this.playbackFor(user.id),status:pending.length?'pending':'ok',message:''})
      if(pending.length) await this.flush()
    } catch(err) {
      if(seq!==this.generation)return
      if(err.status===401)return this.expire()
      this.update({ready:true,status:'offline',message:this.state.user?t('同步暂时中断，联网后重试。','Sync paused. Reconnect and retry.'):t('账号服务暂时不可用，仍可阅读。','Accounts are temporarily unavailable. You can keep reading.')})
    } finally {
      if(this.refreshing===seq)this.refreshing=null
      if(seq===this.generation && this.state.user && this.state.status==='pending')void this.flush()
    }
  }
  async changeUser(user) {
    this.generation++
    this.retryCount=0
    clearTimeout(this.timer)
    this.confirmed={}
    this.update({user,rows:{},playback:{},status:user?'loading':'guest',ready:!user,message:''})
    if(user)await this.refresh()
  }
  expire() {
    this.generation++
    this.confirmed={}
    this.update({user:null,rows:{},playback:{},ready:true,status:'expired',message:t('账号会话已变化，请重新登录以同步进度。','Your session has changed. Sign in again to sync progress.')})
  }
  save(lesson,patch,uid) {
    if(!uid || this.state.user?.id!==uid || !this.state.ready)return
    const row=this.state.rows[lesson]
    const item={account:uid,lesson,operationId:uuid(),expectedVersion:row?.version??0,time:Date.now(),...patch}
    this.remember(item)
    this.update({status:'pending',message:''})
    if(this.refreshing!==this.generation) void this.flush()
  }
  saveVideo({id,lesson,durationMs},positionMs,ended,uid) {
    if(!uid || this.state.user?.id!==uid || !this.state.ready || !Number.isFinite(positionMs))return
    const position=ended?durationMs:Math.max(0,Math.min(durationMs,Math.round(positionMs)))
    const current=this.state.playback[id]
    if(current?.positionMs===position && current.ended===ended)return
    // Keep an unacknowledged write, a pending finish if rewatching, and
    // only the latest seek. Never change a request that might have committed.
    let before
    for(const op of this.pending.values()) {
      if(op.account!==uid || op.video!==id)continue
      if(op.sent || (op.ended&&!ended&&!before?.ended&&!this.confirmed[id]?.completed))before=op
      else this.forget(op)
    }
    const expectedVersion=before?before.expectedVersion+1:this.confirmed[id]?.version??0
    this.remember({account:uid,video:id,lesson,durationMs,operationId:uuid(),expectedVersion,after:before?.operationId,
      time:Date.now(),positionMs:position,ended})
    const offline=this.state.status==='offline'
    this.update({playback:this.playbackFor(uid),...(!offline && {status:'pending',message:''})})
    if(!offline && this.refreshing!==this.generation)void this.flush()
  }
  async flush() {
    const seq=this.generation, uid=this.state.user?.id
    if(!uid || this.sending===seq)return
    this.sending=seq
    clearTimeout(this.timer)
    let conflicts=0
    try{
      while(seq===this.generation) {
        const item=[...this.pending.values()].find(x=>x.account===uid)
        if(!item)break
        try{
          if(item.video && !item.sent){item.sent=true;this.remember(item)}
          const path=item.video?'/playback/'+item.video:'/progress/'+item.lesson
          const {record}=await this.api(path,item,'PUT')
          if(seq!==this.generation)return
          conflicts=0
          if(item.video){this.acceptVideo(item,record);continue}
          this.forget(item)
          const current=this.state.rows[record.lesson]
          if(!current || current.version<=record.version)this.update({rows:{...this.state.rows,[record.lesson]:record}})
        } catch(err) {
          if(seq!==this.generation)return
          if(err.status===401||err.status===403)return this.expire()
          if(item.video && err.status===409 && err.conflict && err.record) {
            this.acceptVideo(item,err.record,true)
            continue
          }
          if(err.status===409 && err.conflict && ++conflicts<=3) {
            const latest=err.record
            item.expectedVersion=latest?.version??0
            if(latest?.updated>item.time && item.rating)delete item.rating
            this.remember(item)
            continue
          }
          if([400,404,413,422].includes(err.status)){
            this.forget(item)
            this.update({status:'error',message:err.message,playback:this.playbackFor(uid)})
            return
          }
          this.update({status:'offline',message:this.memoryOnly?t('记录暂存于本页，请保持页面打开并重试。','Progress is saved on this page only. Keep it open and try again.'):t('进度已暂存，联网后继续同步。','Progress saved on this device. Sync will resume when you reconnect.')})
          if(this.retryCount<3)this.timer=setTimeout(()=>this.flush(),1000*2**this.retryCount++)
          return
        }
      }
      if(seq===this.generation) {
        this.retryCount=0
        this.update({status:'ok',message:''})
      }
    } finally { if(this.sending===seq)this.sending=null }
  }
}
