import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openApi} from '../server/api.mjs'
import lib from '../content/zh-CN/library.json' with {type:'json'}
import quizzes from '../content/zh-CN/quizzes.json' with {type:'json'}
import audio from '../content/zh-CN/narrations.json' with {type:'json'}
import videos from '../content/zh-CN/videos.json' with {type:'json'}

const lessons=lib.flatMap(r=>r.sections.flatMap(s=>s.lessons))
const lesson=kind=>lessons.find(l=>l.kind===kind).id
const endpoint=id=>'/progress/'+id
const op=()=>randomUUID()
test('账号、并发同步、重试和持久化',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'learning-'))
  const filename=join(folder,'state.db')
  let time=Date.now()
  let api=openApi({filename,now:()=>time})
  const server=createServer((req,res)=>api.handle(req,res))
  t.after(async()=>{
    if(server.listening)await new Promise(r=>server.close(r))
    api.close()
    rmSync(folder,{recursive:true,force:true})
  })
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).on('error',reject))
  const origin='http://127.0.0.1:'+server.address().port
  function client(){
    let cookie=''
    return async(path,body,status=200,headers={})=>{
      const res=await fetch(origin+'/api'+path,{method:body?path.startsWith('/progress/')||path.startsWith('/playback/')?'PUT':'POST':'GET',
        headers:{origin,cookie,'Content-Type':'application/json','X-Course-Client':'1',...headers},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(5000)})
      const set=res.headers.get('set-cookie')
      if(set){assert.match(set,/HttpOnly/);assert.match(set,/SameSite=Lax/);cookie=set.split(';')[0]}
      const data=await res.json()
      assert.equal(res.status,status,path+': '+(data.message||res.status))
      return data
    }
  }
  const a=client(),b=client(),c=client(),guest=client()
  const creds={email:'reader@example.test',password:op()}
  const id=lesson('lesson'),url=endpoint(id)
  await t.test('匿名、跨站、错误字段和重复注册',async()=>{
    await guest('/progress',undefined,401)
    await guest(url,{},401)
    await guest('/register',creds,403,{origin:'https://other.example'})
    const bad=await a('/register',{...creds,email:'abc'},422)
    assert.equal(bad.field,'email');assert.match(bad.message,/邮箱格式不正确.*完整地址/)
    assert.match((await a('/register',{...creds,password:'abc'},422)).message,/10 到 128/)
    const x=await a('/login',creds,401)
    const registered=await a('/register',creds)
    assert.ok(registered.recoveryCode)
    await b('/register',creds,409)
    assert.deepEqual(x,await b('/login',{...creds,password:op()},401))
  })
  const owner=(await a('/me')).user.id
  const login=await b('/login',{...creds,email:creds.email.toUpperCase()})
  assert.equal(owner,login.user.id)
  const write=(version,fields)=>({expectedVersion:version,operationId:op(),account:owner,...fields})
  await t.test('双端读取、重放去重和版本冲突',async()=>{
    const m=write(0,{position:.42})
    await a(url,m)
    assert.equal((await b('/progress')).records[0].position,.42)
    assert.ok((await a(url,m)).repeated)
    assert.match((await a(url,{...m,position:.55},422)).message,/重复操作/)
    const conflict=await b(url,write(0,{completed:true}),409)
    assert.equal(conflict.record.version,1)
    await b(url,write(1,{completed:true}))
    const r=await a(url,write(2,{position:.1,completed:false}))
    assert.ok(r.record.completed);assert.equal(r.record.position,.42)
    await a(url,write(3,{position:2}),422)
    await a('/progress/unknown',write(0,{}),404)
    await a(endpoint(lesson('replay')),write(0,{completed:true}),422)
    const same=write(3,{position:.7})
    const res=await Promise.all([a(url,same),b(url,same)])
    assert.equal(res.filter(r=>r.repeated).length,1)
    assert.equal((await b('/progress')).records[0].version,4)
  })
  await t.test('不同账号隔离、文章评价和自测服务端计分',async()=>{
    const other=(await c('/register',{...creds,email:'another@example.test'})).user
    assert.deepEqual((await c('/progress')).records,[])
    await c(url,write(0,{position:.7}),403)
    await a(url,{...write(0,{}),account:other.id},403)
    const q=endpoint(lesson('quiz')), answers=quizzes['ai-foundations'].map(v=>v[2])
    assert.match((await a(q,write(0,{answers:[1]}),422)).message,/未作答/)
    await a(q,write(0,{completed:true}),422)
    const correct=await a(q,write(0,{answers}))
    assert.equal(correct.record.score,5)
    const retry=await b(q,write(1,{answers:answers.map(n=>(n+1)%3)}))
    assert.equal(retry.record.score,5)
    const article=endpoint(lesson('article'))
    await b(article,write(0,{rating:5}))
    assert.equal((await a('/progress')).records.find(r=>r.rating).rating,5)
    assert.deepEqual((await c('/progress')).records,[])
  })
  await t.test('旧版数据库升级保留两台设备的会话与图文记录',async()=>{
    api.close()
    const v1=new DatabaseSync(filename)
    v1.exec('DROP TABLE playback; PRAGMA user_version=1')
    v1.close()
    api=openApi({filename,now:()=>time})
    for(const client of [a,b]) {
      const data=await client('/progress')
      assert.equal(data.records.length,3)
      assert.equal(data.records.find(r=>r.lesson===id).version,4)
      assert.deepEqual(data.playback,[])
    }
  })
  await t.test('视频进度校验账号、章节、时间及完成标记',async()=>{
    const v=videos[0], path='/playback/'+v.id
    const m=write(0,{lesson:v.lesson,positionMs:12345,ended:false})
    await guest(path,m,401)
    await c(path,m,403)
    await a(path,m,403,{origin:'https://other.example'})
    assert.match((await a('/playback/00',m,404)).message,/找不到这段视频/)
    const wrong=await a(path,{...m,lesson:videos[1].lesson},422)
    assert.equal(wrong.field,'lesson')
    assert.match(wrong.message,/视频与当前章节不匹配.*重新打开/)
    for(const positionMs of [undefined,-1,0.51,v.durationMs+1,'234']) {
      const bad=await a(path,{...m,positionMs},422)
      assert.equal(bad.field,'positionMs')
      assert.match(bad.message,/超出.*重新定位/)
    }
    assert.equal((await a(path,{...m,ended:true},422)).field,'ended')
    assert.deepEqual((await a('/progress')).playback,[])
    const results=await Promise.all([a(path,m),b(path,m)])
    assert.equal(results.filter(r=>r.repeated).length,1)
    assert.match((await a(path,{...m,positionMs:3},422)).message,/重复操作/)
    assert.equal((await b('/progress')).playback[0].positionMs,12345)
    const stale=await b(path,{...m,operationId:op(),positionMs:999},409)
    assert.equal(stale.record.positionMs,12345)
    const rewind=await b(path,write(1,{lesson:v.lesson,positionMs:456,ended:false}))
    assert.equal(rewind.record.positionMs,456)
    assert.equal(rewind.record.completed,false)
    const finish=await a(path,write(2,{lesson:v.lesson,positionMs:v.durationMs,ended:true}))
    assert.ok(finish.record.completed && finish.record.ended)
    const again=await b(path,write(3,{lesson:v.lesson,positionMs:7200,ended:false}))
    assert.equal(again.record.ended,false)
    assert.ok(again.record.completed)
    assert.deepEqual((await c('/progress')).playback,[])
  })
  await t.test('逐个匹配全部视频，演示、主课与两版问答分别存储',async()=>{
    for(const [i,v] of videos.entries()) {
      if(i===0)continue
      await a('/playback/'+v.id,write(0,{lesson:v.lesson,positionMs:100+i,ended:false}))
    }
    const {records,playback}=await b('/progress')
    assert.equal(records.length,3)
    assert.equal(playback.length,28)
    for(const [i,v] of videos.entries()) {
      const r=playback.find(row=>row.video===v.id)
      assert.equal(r.lesson,v.lesson)
      assert.equal(r.positionMs,i?100+i:7200)
    }
    assert.deepEqual((await c('/progress')).playback,[])
  })
  await t.test('已保存及离线补传的旧版片尾对应新版终点，中段续看和重复提交不受影响',async()=>{
    const db=new DatabaseSync(filename)
    try {
      db.prepare("UPDATE playback SET positionMs=3250000 WHERE video='26'").run()
      db.prepare("UPDATE playback SET positionMs=1884282,ended=1,completed=1 WHERE video='24'").run()
    } finally {db.close()}
    for(const client of [a,b]) {
      const {playback}=await client('/progress')
      for(const [id,old] of [['24',1884282],['26',3339610]]) {
        const video=videos.find(v=>v.id===id)
        const item=playback.find(r=>r.video===id)
        assert.equal(item.positionMs,video.durationMs)
        assert(item.ended && item.completed && item.version===1)
        const path='/playback/'+id
        const queued=write(1,{video:id,sent:true,lesson:video.lesson,positionMs:old,ended:true})
        const bad=await client(path,{...queued,durationMs:video.durationMs},422)
        assert.equal(bad.field,id==='26'?'positionMs':'ended')
        assert.match(bad.message,/重新定位|重新打开/)
      }
    }
    for(const [id,positionMs] of [['24',1884282],['26',3270000]]) {
      const v=videos.find(v=>v.id===id), path='/playback/'+id
      const queued=write(1,{video:id,sent:true,lesson:v.lesson,positionMs,ended:id==='24'})
      const {record}=await a(path,queued)
      assert.equal(record.positionMs,v.durationMs)
      assert.equal(record.version,2)
      assert(record.ended && record.completed)
      assert.equal((await b(path,queued)).repeated,true)
      assert.match((await b(path,{...queued,positionMs:v.durationMs,ended:true},422)).message,/重复操作/)
      const replay=await b(path,write(2,{lesson:v.lesson,positionMs:91234,ended:false}))
      assert.equal(replay.record.positionMs,91234)
      assert(replay.record.completed && !replay.record.ended)
    }
    assert.deepEqual((await c('/progress')).playback,[])
  })
  await t.test('112 条朗读进度按账号、章节和语种保存，重复写入、越界和异地冲突不覆盖',async()=>{
    const [en,zh]=audio
    const path='/playback/'+en.id
    const m=write(0,{lesson:en.lesson,positionMs:12345,ended:false})
    await guest(path,m,401)
    assert.match((await a(path,{...m,lesson:audio[2].lesson},422)).message,/音频与当前章节不匹配.*重新打开/)
    assert.match((await a(path,{...m,ended:true},422)).message,/音频时长不符.*重新打开/)
    assert.match((await a(path,{...m,positionMs:en.durationMs+1},422)).message,/超出本段音频.*重新定位/)
    const results=await Promise.all([a(path,m),b(path,m)])
    assert.equal(results.filter(r=>r.repeated).length,1)
    const stale=await b(path,{...m,operationId:op(),positionMs:314},409)
    assert.equal(stale.record.positionMs,12345)
    for(const [i,v] of audio.entries()){
      if(i)await a('/playback/'+v.id,write(0,{lesson:v.lesson,positionMs:2000+i,ended:false}))
    }
    const {playback}=await b('/progress')
    assert.equal(playback.length,28+112)
    for(const [i,v] of audio.entries()){
      const r=playback.find(row=>row.video===v.id)
      assert.equal(r.lesson,v.lesson)
      assert.equal(r.positionMs,i?2000+i:12345)
    }
    await a(path,write(1,{lesson:en.lesson,positionMs:en.durationMs,ended:true}))
    const updated=(await b('/progress')).playback
    assert.equal(updated.find(r=>r.video===en.id).completed,true)
    assert.equal(updated.find(r=>r.video===zh.id).completed,false)
    assert.deepEqual((await c('/progress')).playback,[])
  })
  await t.test('重启、恢复码轮换、撤销旧会话及过期',async()=>{
    api.close();api=openApi({filename,now:()=>time})
    assert.equal((await b('/progress')).records.length,3)
    const code=(await a('/recover-code',creds)).recoveryCode
    const change={...creds,password:op(),recoveryCode:code}
    await a('/reset',{...change,recoveryCode:op()},422)
    const reset=await a('/reset',change)
    assert.notEqual(reset.recoveryCode,code)
    await b('/progress',undefined,401)
    await b('/reset',change,422)
    await b('/login',creds,401)
    await b('/login',change)
    assert.equal((await b('/progress')).records.length,3)
    const restored=(await b('/progress')).playback
    assert.equal(restored.filter(r=>r.video.startsWith('audio-')).length,audio.length)
    assert.equal(restored.filter(r=>!r.video.startsWith('audio-')).length,videos.length)
    await a('/logout',{});await a('/logout',{})
    await a('/progress',undefined,401)
    assert.equal((await b('/me')).user.id,owner)
    time+=31*86400000
    await b('/progress',undefined,401)
    assert.equal((await b('/me')).user,null)
  })
})
