import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { isIP } from 'node:net'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openCommunity } from './community.mjs'
import library from '../content/zh-CN/library.json' with {type:'json'}
import questions from '../content/zh-CN/quizzes.json' with {type:'json'}
import videos from '../content/zh-CN/videos.json' with {type:'json'}
import narrations from '../content/zh-CN/narrations.json' with {type:'json'}

const videoById = new Map([...videos,...narrations].map(v=>[v.id,v]))
// The previous 24 and 26 had the same timeline up to the new cut.
// Keep the old operation signature for a device retrying a queued write.
const previousEndMs = new Map([['24',1884282],['26',3339610]])
function atCurrentCut(info,record) {
  const oldEnd=previousEndMs.get(info?.id)
  if(!oldEnd || !Number.isSafeInteger(record.positionMs) || record.positionMs>oldEnd)return record
  if((record.ended===true && record.positionMs===oldEnd) ||
      (record.ended===false && record.positionMs>info.durationMs)) {
    return {...record,positionMs:info.durationMs,ended:true,completed:true}
  }
  return record
}
const baseRecords = new Map()
for (const course of library) for (const group of course.sections) {
  for (const lesson of group.lessons) baseRecords.set(lesson.id, {course:course.slug, kind:lesson.kind})
}
const secret = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest('hex')
const derive = promisify(scrypt)
const hashPassword = (password,salt) => derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
const age = 30 * 24 * 3600
const invalidAuth = '邮箱或密码不正确，请检查输入或使用恢复码重设密码。'
function fail(status, message, field) {
  throw Object.assign(new Error(message), {status, field})
}
function checkWrite(owner,{account,operationId,expectedVersion}) {
  if(account!==owner) fail(403,'当前账号已切换，请刷新后再继续学习。')
  if(typeof operationId!=='string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(operationId) ||
    !Number.isSafeInteger(expectedVersion) || expectedVersion<0) fail(422,'学习记录版本无效，请刷新后重试。')
}
async function read(req,maximum=8192) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '') || req.headers['x-course-client'] !== '1') {
    fail(403,'请从本站页面重新提交请求。')
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maximum) fail(413,maximum>8192?'头像数据过大，请重新选择图片。':'填写内容过长，请缩短后重试。')
    chunks.push(chunk)
  }
  let value
  try { value = JSON.parse(Buffer.concat(chunks).toString()) }
  catch { fail(400,'提交的内容格式有误，请刷新页面后重试。') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400,'请检查表单格式后重新提交。')
  return value
}
function credentials(body,login) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) fail(422,'请填写邮箱地址。','email')
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(422,'邮箱格式不正确，请填写完整地址，例如 name@example.com。','email')
  const pwd = body.password
  if (typeof pwd!=='string' || !pwd.trim()) fail(422,'请填写密码。','password')
  if (pwd.length>128 || (!login && pwd.length<10)) fail(422,'密码长度须为 10 到 128 个字符。','password')
  return email
}
export function openApi({
  filename = process.env.COURSE_DB || fileURLToPath(new URL('../.private/course.sqlite',import.meta.url)),
  publicOrigin = process.env.PUBLIC_ORIGIN || '', now = Date.now, limit = 40, unixProxy = false
}={}) {
  const records=new Map(baseRecords)
  const secure=publicOrigin.startsWith('https://')
  const cookieName=secure?'__Host-grok_cn_session':'grok_cn_session'
  const sessionPattern=new RegExp('^'+cookieName+'=([a-zA-Z0-9_-]{43})$')
  if(unixProxy && !secure)throw new Error('代理服务需要 HTTPS 对外地址。')
  if (filename !== ':memory:') {
    const folder=dirname(resolve(filename))
    mkdirSync(folder,{recursive:true,mode:0o700})
  }
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;`)
  const schema = db.prepare('PRAGMA user_version').get().user_version
  if (schema > 2) throw new Error('当前数据库版本较新，无法打开。')
  if (!schema) db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL,
      hash BLOB NOT NULL, recovery TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE TABLE sessions (
      token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX sessions_owner ON sessions(owner);
    CREATE TABLE progress (
      owner TEXT NOT NULL REFERENCES users(id), lesson TEXT NOT NULL, position REAL NOT NULL,
      completed INTEGER NOT NULL, score INTEGER, rating INTEGER, version INTEGER NOT NULL,
      updated INTEGER NOT NULL, PRIMARY KEY(owner,lesson)
    ) STRICT;
    CREATE TABLE operations (
      owner TEXT NOT NULL REFERENCES users(id), op TEXT NOT NULL, signature TEXT NOT NULL,
      created INTEGER NOT NULL, PRIMARY KEY(owner,op)
    ) STRICT;
    PRAGMA user_version=1;
    COMMIT;`)
  if (schema < 2) db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE playback (
      owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      video TEXT NOT NULL, lesson TEXT NOT NULL, positionMs INTEGER NOT NULL CHECK(positionMs>=0),
      ended INTEGER NOT NULL CHECK(ended IN (0,1)), completed INTEGER NOT NULL CHECK(completed IN (0,1)),
      version INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(owner,video)
    ) STRICT;
    PRAGMA user_version=2;
    COMMIT;`)
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE')
    try {const v=fn(); db.exec('COMMIT');return v}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  const throttles = new Map()
  let nextPrune=0, deriving=0
  function throttle(key,maximum) {
    const t = now()
    if (t>=nextPrune) {
      for(const [k,val] of throttles) if (val.until<=t) throttles.delete(k)
      nextPrune=t+15000
    }
    let v=throttles.get(key)
    if(!v && throttles.size>=8192)fail(429,'账号请求过多，请稍后再试。')
    if (!v || v.until<=t) throttles.set(key, v={n:0,until:t+60000})
    if (++v.n>maximum) fail(429,'尝试次数过多，请在一分钟后重试。')
  }
  async function derivePassword(password,salt) {
    // Four concurrent scrypt jobs use about 128 MiB. Never queue unbounded work.
    if(deriving>=4)fail(503,'账号服务繁忙，本次未提交，请稍后再试。')
    deriving++
    try {return await hashPassword(password,salt)}
    finally {deriving--}
  }
  const userByEmail = db.prepare('SELECT * FROM users WHERE email=?')
  const identity = db.prepare('SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.owner WHERE token=? AND expires>?')
  const selectProgress = db.prepare('SELECT lesson,position,completed,score,rating,version,updated FROM progress WHERE owner=? AND lesson=?')
  const asRecord = row => row && {...row,completed:!!row.completed}
  const selectVideo = 'SELECT video,lesson,positionMs,ended,completed,version,updated FROM playback WHERE owner=?'
  const oneVideo = db.prepare(selectVideo+' AND video=?')
  const allVideos = db.prepare(selectVideo+' ORDER BY updated DESC')
  const asVideo = row => row && atCurrentCut(videoById.get(row.video),{...asRecord(row),ended:!!row.ended})
  const priorOperation = db.prepare('SELECT signature FROM operations WHERE owner=? AND op=?')
  const logOperation = db.prepare('INSERT INTO operations VALUES (?,?,?,?)')
  const putVideo = db.prepare(`INSERT INTO playback (owner,video,lesson,positionMs,ended,completed,version,updated)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(owner,video) DO UPDATE SET
    positionMs=excluded.positionMs,ended=excluded.ended,completed=excluded.completed,
    version=excluded.version,updated=excluded.updated`)
  function playback(owner,id,body) {
    checkWrite(owner,body)
    const info=videoById.get(id)
    if(!info)fail(404,'找不到这段视频，请从课程目录重新进入。')
    const {operationId:op,expectedVersion:version,lesson}=body
    const audio=info.slot==='audio'
    if(lesson!==info.lesson)fail(422,audio?'音频与当前章节不匹配，请重新打开该章节。':'视频与当前章节不匹配，请重新打开该章节。','lesson')
    const queuedBeforeCut=body.video===id && body.sent===true && body.durationMs===undefined
    const {positionMs,ended}=queuedBeforeCut?atCurrentCut(info,body):body
    if(!Number.isSafeInteger(positionMs)||positionMs<0||positionMs>info.durationMs)
      fail(422,audio?'播放位置超出本段音频的时长，请重新定位。':'播放位置超出本段视频的时长，请重新定位。','positionMs')
    if(typeof ended!=='boolean'||(ended && positionMs!==info.durationMs))
      fail(422,audio?'播放结束标记与音频时长不符，请重新打开音频。':'播放结束标记与片尾位置不符，请重新打开视频。','ended')
    const signature=digest(JSON.stringify(['playback',id,lesson,version,body.positionMs,body.ended]))
    return tx(()=>{
      const prior=priorOperation.get(owner,op)
      const old=asVideo(oneVideo.get(owner,id))
      if(prior) {
        if(prior.signature!==signature)fail(422,'重复操作的内容不一致，请刷新播放进度。')
        return {record:old,repeated:true}
      }
      if((old?.version??0)!==version) return {conflict:true,record:old??null,message:'其他设备更新了播放位置，已保留该位置。'}
      const stamp=now()
      // A deliberate rewind is a valid resume point. Only the completion flag is monotone.
      putVideo.run(owner,id,lesson,positionMs,+ended,Number(ended||!!old?.completed),version+1,stamp)
      logOperation.run(owner,op,signature,stamp)
      return {record:asVideo(oneVideo.get(owner,id))}
    })
  }
  function change(owner,id,body) {
    const info=records.get(id)
    if (!info) fail(404,'找不到这一节，请从课程目录重新进入。')
    if(info.kind==='unavailable')fail(422,'本节暂无公开正文，暂时无法记录完成状态。')
    const {operationId:op,expectedVersion:version,position,completed,answers,rating}=body
    checkWrite(owner,body)
    if (position!==undefined && (!Number.isFinite(position)||position<0||position>1)) fail(422,'阅读位置超出范围，请重新打开该章节。','position')
    if (completed!==undefined && typeof completed!=='boolean') fail(422,'完成状态格式不正确，请重新打开本节。')
    if (rating!==undefined && (info.kind!=='article'||!Number.isInteger(rating)||rating<1||rating>5)) fail(422,'文章评价需要选择 1 至 5 星。','rating')
    let result
    if (answers!==undefined) {
      const quiz=questions[info.course]
      if (info.kind!=='quiz'||!quiz||!Array.isArray(answers)||answers.length!==quiz.length||
        !answers.every((a,i)=>Number.isInteger(a)&&a>=0&&a<quiz[i][1].length)) fail(422,'自测有题目未作答，请检查后提交。','answers')
      result=quiz.filter((q,i)=>answers[i]===q[2]).length
    }
    if (info.kind==='replay') fail(422,'录像进度由播放器记录，请打开视频继续观看。')
    if (completed && info.kind==='quiz'&&result===undefined) fail(422,'本次自测尚未作答，请完成答题后提交。')
    const signature=digest(JSON.stringify([id,version,position,completed,answers,rating]))
    return tx(()=>{
      const prior=priorOperation.get(owner,op)
      const old=asRecord(selectProgress.get(owner,id))
      if(prior) {
        if(prior.signature!==signature) fail(422,'重复操作的内容不一致，请刷新学习记录。')
        return {record:old,repeated:true}
      }
      if ((old?.version||0)!==version) return {conflict:true,record:old||null,message:'另一台设备有更新，正在合并学习进度。'}
      const stamp=now()
      const score=result===undefined?old?.score??null:Math.max(old?.score??0,result)
      db.prepare(`INSERT INTO progress VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(owner,lesson)
        DO UPDATE SET position=excluded.position,completed=excluded.completed,score=excluded.score,
        rating=excluded.rating,version=excluded.version,updated=excluded.updated`)
        .run(owner,id,Math.max(position??0,old?.position??0),Number(!!(old?.completed||completed||result!==undefined)),
          score,rating??old?.rating??null,version+1,stamp)
      logOperation.run(owner,op,signature,stamp)
      return {record:asRecord(selectProgress.get(owner,id))}
    })
  }
  const context={db,tx,now,records,throttle,fail,digest}
  const community=openCommunity(context)
  const communityPath='/api/community/'
  async function handle(req,res) {
    const send=(status,obj)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(JSON.stringify(obj))
    }
    const cookie=(token,seconds)=>res.setHeader('Set-Cookie',`${cookieName}=${token}; HttpOnly; Path=/; Max-Age=${seconds}; SameSite=Lax${secure?'; Secure':''}`)
    const path=req.url.split('?')[0]
    const method=req.method
    try {
      if(!['GET','POST','PUT'].includes(method)) fail(405,'请求方式有误。')
      const origin=publicOrigin||'http://'+req.headers.host
      if ((req.headers.origin!==undefined || (secure && method!=='GET')) && req.headers.origin!==origin ||
          req.headers['sec-fetch-site']==='cross-site') fail(403,'请从本站页面重新操作。')
      const tokens=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='))
      const sid=digest(tokens.length===1 ? tokens[0].match(sessionPattern)?.[1]||'' : '')
      const user=identity.get(sid,now())
      if(method==='GET' && path==='/api/me') return send(200,{user:user||null})
      if(path.startsWith('/api/trial/'))fail(404,'找不到此功能，请返回课程首页。')
      const body=method==='GET'?null:await read(req,path===communityPath+'profile'?40960:8192)
      // The Unix socket is only writable by our reverse proxy. Never use forwarding headers over TCP.
      const address=unixProxy && !req.socket.remoteAddress ? req.headers['x-real-ip'] : req.socket.remoteAddress
      if(path.startsWith(communityPath)){
        const params=new URLSearchParams(req.url.split('?')[1])
        const current=identity.get(sid,now())
        return community({action:path.slice(communityPath.length),method,body,user:current,send,res,
          since:params.get('since'),view:params.get('view'),account:req.headers['x-course-account']})
      }
      if (method==='POST' && path==='/api/logout') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(sid)
        cookie('',0)
        return send(200,{user:null})
      }
      if (method==='POST' && ['/api/register','/api/login','/api/reset','/api/recover-code'].includes(path)) {
        if(!isIP(address||''))fail(503,'无法确认请求来源，本次未提交，请稍后再试。')
        throttle('ip:'+address,limit)
        const login=path==='/api/login',reset=path==='/api/reset',rotate=path==='/api/recover-code'
        const email=credentials(body,login||rotate)
        throttle('email:'+digest(email),Math.ceil(limit/2))
        const row=userByEmail.get(email)
        const salt=((login||rotate)&&row)?row.salt:secret()
        const derived=await derivePassword(body.password,salt)
        const recoveryCode=randomBytes(20).toString('hex').match(/.{8}/g).join('-')
        const token=secret()
        const id=tx(()=>{
          const current=userByEmail.get(email)
          if (login||rotate) {
            if(!current||current.salt!==salt||!timingSafeEqual(current.hash,derived)) fail(401,invalidAuth,'password')
            if(rotate) {
              if(current.id!==user?.id || !identity.get(sid,now())) fail(401,'会话已过期，请重新登录。')
              db.prepare('UPDATE users SET recovery=? WHERE id=?').run(digest(recoveryCode),current.id)
              return current.id
            }
          } else if(reset) {
            if(typeof body.recoveryCode!=='string' || !body.recoveryCode.trim()) fail(422,'请输入注册时保存的恢复码。','recoveryCode')
            if(!current||current.recovery!==digest(body.recoveryCode.trim().toLowerCase())) fail(422,'邮箱或恢复码不匹配，请检查后重试。','recoveryCode')
            db.prepare('UPDATE users SET salt=?,hash=?,recovery=? WHERE id=?').run(salt,derived,digest(recoveryCode),current.id)
            db.prepare('DELETE FROM sessions WHERE owner=?').run(current.id)
          } else {
            if(current) fail(409,'这个地址无法注册新账号。请尝试登录或使用恢复码。','email')
            db.prepare('INSERT INTO users VALUES (?,?,?,?,?)').run(randomUUID(),email,salt,derived,digest(recoveryCode))
          }
          const uid=current?.id||userByEmail.get(email).id
          db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now(),sid)
          db.prepare('DELETE FROM operations WHERE created<?').run(now()-90*86400000)
          db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),uid,now()+age*1000)
          return uid
        })
        if(!rotate) cookie(token,age)
        return send(200,{user:{id,email},...(!login?{recoveryCode}:{})})
      }
      if(!user||!identity.get(sid,now())) fail(401,'登录已过期，请重新登录以同步进度。')
      if(path==='/api/progress'&&method==='GET') {
        const list=db.prepare('SELECT lesson,position,completed,score,rating,version,updated FROM progress WHERE owner=? ORDER BY updated DESC').all(user.id)
        return send(200,{account:user.id,records:list.map(asRecord),playback:allVideos.all(user.id).map(asVideo)})
      }
      if(path.startsWith('/api/playback/')&&method==='PUT'){
        const result=playback(user.id,path.slice('/api/playback/'.length),body)
        return send(result.conflict?409:200,result)
      }
      if(path.startsWith('/api/progress/')&&method==='PUT'){
        const result=change(user.id,path.slice(14),body)
        return send(result.conflict?409:200,result)
      }
      fail(404,'找不到此功能，请返回课程首页。')
    } catch(e) {
      if(e.status) return send(e.status,{message:e.message,field:e.field})
      const ref=randomUUID().slice(0,10)
      console.error(JSON.stringify({ref,code:e.code||'error',method}))
      send(500,{message:`暂时无法确认保存结果，请刷新核对后再试。问题编号 ${ref}。`})
    }
  }
  return {handle,close:()=>db.close()}
}
