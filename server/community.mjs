import {randomUUID} from 'node:crypto'
import {crc32,deflateSync} from 'node:zlib'

const invisible=/[\u0000-\u0009\u000B-\u001F\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\uFEFF]/u
const namePattern=/^[\p{L}\p{M}\p{N} ·._-]+$/u
const side=96
function u32(n){
  const b=Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type,bytes){
  const data=Buffer.concat([Buffer.from(type),bytes])
  return Buffer.concat([u32(bytes.length),data,u32(crc32(data))])
}
// Accept exactly 96 x 96 RGB pixels. No uploaded file, URL or original metadata is served.
export function png(pixels,fail){
  if(typeof pixels!=='string'||pixels.length!==side*side*4||!/^[A-Za-z0-9+/]+$/.test(pixels))
    fail(422,'头像数据不完整，请重新选择 JPG、PNG 或 WebP 图片。','avatar')
  const rgb=Buffer.from(pixels,'base64')
  const lines=Buffer.alloc(side*(1+3*side))
  for(let row=0;row<side;row++){
    const begin=row*3*side
    rgb.copy(lines,begin+row+1,begin,begin+3*side)
  }
  const header=Buffer.concat([u32(side),u32(side),Buffer.from([8,2,0,0,0])])
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(lines)),chunk('IEND',Buffer.alloc(0))])
}

export function openCommunity({db,records,tx,now,throttle,fail,digest},profileFields=()=>({})){
  // Additive tables keep existing account/progress schema v2 readable after rollback.
  db.exec('BEGIN IMMEDIATE;'+
    'CREATE TABLE IF NOT EXISTS community_revisions(scope TEXT PRIMARY KEY, version INTEGER NOT NULL) STRICT;'+
    'CREATE TABLE IF NOT EXISTS community_profiles(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,'+
    ' name TEXT NOT NULL, avatar BLOB, ref TEXT UNIQUE, version INTEGER NOT NULL) STRICT;'+
    'CREATE TABLE IF NOT EXISTS community_likes(owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'+
    ' course TEXT NOT NULL,PRIMARY KEY(course,owner)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS community_posts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL REFERENCES users(id),'+
    " lesson TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('chat','question','reply')),"+
    " parent INTEGER REFERENCES community_posts(id), body TEXT NOT NULL, created INTEGER NOT NULL, removed INTEGER) STRICT;"+
    'CREATE INDEX IF NOT EXISTS community_by_lesson ON community_posts(lesson,kind,id);'+
    'CREATE INDEX IF NOT EXISTS community_by_parent ON community_posts(parent,id);'+
    'CREATE TABLE IF NOT EXISTS community_writes(owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,'+
    ' op TEXT NOT NULL, signature TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(owner,op)) STRICT;'+
    'CREATE INDEX IF NOT EXISTS community_by_created ON community_writes(created);COMMIT;')
  const revision=db.prepare('SELECT version FROM community_revisions WHERE scope=?')
  const bump=db.prepare('INSERT INTO community_revisions VALUES (?,1) ON CONFLICT(scope) DO UPDATE SET version=version+1')
  const version=scope=>revision.get(scope)?.version||0
  let pruneAt=0
  const profile=db.prepare('SELECT name,ref,version FROM community_profiles WHERE owner=?')
  const mine=owner=>({...profile.get(owner)||{name:'新同学',ref:null,version:0},...profileFields(owner)})
  const row="SELECT p.id,p.kind,p.parent,p.created,p.owner=? AS mine,p.removed IS NOT NULL AS removed,"+
    "p.body,a.name,a.ref FROM community_posts p LEFT JOIN community_profiles a ON a.owner=p.owner "
  const chats=db.prepare(row+"WHERE p.lesson=? AND p.kind='chat' AND p.removed IS NULL ORDER BY p.id DESC LIMIT 60")
  const questions=db.prepare(row+"WHERE p.lesson=? AND p.kind='question' AND (p.removed IS NULL OR EXISTS "+
    "(SELECT 1 FROM community_posts r WHERE r.parent=p.id AND r.removed IS NULL)) ORDER BY p.id DESC LIMIT 40")
  const replies=db.prepare(row+'WHERE p.parent=? AND p.removed IS NULL ORDER BY p.id DESC LIMIT 40')
  const visible=r=>({...r,mine:!!r.mine,removed:!!r.removed,...(r.removed?{name:'',ref:null,mine:false,body:''}:r.name==null?{name:'新同学',defaultName:true}:{})})
  const stats=db.prepare('SELECT count(*) AS likes,count(CASE WHEN owner=? THEN 1 END) AS liked FROM community_likes WHERE course=?')
  const prior=db.prepare('SELECT signature FROM community_writes WHERE owner=? AND op=?')
  function target(id){
    const info=records.get(id)
    if(!info)fail(404,'找不到本节课程，请从课程目录重新进入。','lesson')
    return info
  }
  function board(owner,id,view,since){
    const info=target(id)
    // A poll must never reuse another user's likes, another lesson or a different tab.
    const showChat=view!=='question',showQuestions=view!=='chat'
    const token=digest(JSON.stringify([owner,id,version('profiles'),version('likes:'+info.course),
      showChat&&version('chat:'+id),showQuestions&&version('question:'+id)]))
    if(token===since)return {unchanged:true}
    const {likes,liked}=stats.get(owner,info.course)
    return {token,likes,liked:!!liked,profile:mine(owner),
      questions:showQuestions?questions.all(owner,id).map(q=>({...visible(q),replies:replies.all(owner,q.id).reverse().map(visible)})):[],
      chat:showChat?chats.all(owner,id).reverse().map(visible):[]}
  }
  function changeProfile(owner,body){
    const old=mine(owner)
    if(body.version!==old.version)fail(409,'另一窗口已更改资料。请重新读取最新资料，再决定是否保存。','version')
    const name=typeof body.name==='string'?body.name.normalize('NFC').trim():''
    if(!name)fail(422,'请填写希望同学看到的昵称。','name')
    if([...name].length>24)fail(422,'昵称不能超过 24 个字，请缩短后再保存。','name')
    if(!namePattern.test(name)||!/[\p{L}\p{N}]/u.test(name))
      fail(422,'昵称请使用汉字、字母或数字，不要填写邮箱或特殊符号。','name')
    const changed=body.avatar!==undefined
    const avatar=changed&&body.avatar!==null?png(body.avatar,fail):null
    const ref=avatar?randomUUID():null
    if(!changed&&old.version)db.prepare('UPDATE community_profiles SET name=?,version=version+1 WHERE owner=?').run(name,owner)
    else db.prepare('INSERT INTO community_profiles VALUES (?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET '+
      'name=excluded.name,avatar=excluded.avatar,ref=excluded.ref,version=excluded.version')
      .run(owner,name,avatar,ref,old.version+1)
  }
  function write(owner,action,body){
    if(action==='profile'){
      throttle('profile:'+owner,12)
      changeProfile(owner,body)
      return 'profiles'
    }
    const info=target(body.lesson)
    if(action==='like'){
      if(typeof body.liked!=='boolean')fail(422,'点赞状态有误，请刷新后再试。','liked')
      if(body.liked)db.prepare('INSERT OR IGNORE INTO community_likes VALUES (?,?)').run(owner,info.course)
      else db.prepare('DELETE FROM community_likes WHERE owner=? AND course=?').run(owner,info.course)
      return 'likes:'+info.course
    }
    if(action==='remove'){
      const removed=Number.isSafeInteger(body.id)&&db.prepare(
        "UPDATE community_posts SET removed=?,body='' WHERE id=? AND lesson=? AND owner=? AND removed IS NULL RETURNING kind")
        .get(now(),body.id,body.lesson,owner)
      if(!removed)fail(404,'这条发言已撤回或不属于你，请刷新本节讨论。')
      return (removed.kind==='chat'?'chat:':'question:')+body.lesson
    }
    const kind=body.kind
    if(!['question','reply','chat'].includes(kind))fail(422,'请选择提问、回答或聊天。','kind')
    const label=kind==='question'?'问题':kind==='reply'?'回答':'消息'
    const text=typeof body.text==='string'?body.text.replace(/\r\n?/g,'\n').trim():''
    if(!text||invisible.test(text))fail(422,'请填写可见的'+label+'内容。','text')
    if([...text].length>600)fail(422,label+'不能超过 600 个字，请缩短后重试。','text')
    if(kind==='reply'&&(!Number.isSafeInteger(body.parent)||!db.prepare(
      "SELECT 1 FROM community_posts WHERE id=? AND lesson=? AND kind='question' AND removed IS NULL").get(body.parent,body.lesson)))
      fail(404,'原问题已撤回或不在本节。回答仍保留，请复制后重新提问。','parent')
    if(kind!=='reply'&&body.parent!=null)fail(422,'只有回答可以关联问题，请重新选择。','parent')
    throttle('posts:'+owner,30)
    if(kind==='question')throttle('questions:'+owner,8)
    db.prepare('INSERT INTO community_posts(owner,lesson,kind,parent,body,created) VALUES (?,?,?,?,?,?)')
      .run(owner,body.lesson,kind,body.parent??null,text,now())
    return (kind==='chat'?'chat:':'question:')+body.lesson
  }
  return function handle(req){
    const {user,action,method,body,send,res,since,view,account}=req
    if(!user)fail(401,'请先登录，再查看个人资料和本节讨论。')
    if(account&&account!==user.id)fail(403,'账号已切换，请刷新页面确认当前身份。','account')
    const owner=user.id
    if(method==='GET'){
      if(action==='profile')return send(200,mine(owner))
      if(action.startsWith('board/'))return send(200,board(owner,action.slice(6),view,since))
      if(action.startsWith('avatar/')){
        const image=db.prepare('SELECT avatar FROM community_profiles WHERE ref=?').get(action.slice(7))
        if(!image?.avatar)fail(404,'头像已更新，请刷新讨论。')
        res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
        return res.end(image.avatar)
      }
    }
    if(method!=='POST'||!['like','profile','post','remove'].includes(action))fail(404,'找不到此功能，请返回课程页。')
    if(body.account!==owner)fail(403,'账号已经切换，请核对当前身份后重新进入。','account')
    const op=body.operationId
    if(typeof op!=='string'||!/^[\w-]{16,80}$/.test(op))fail(422,'缺少提交编号，请刷新后重试。','operationId')
    const hash=digest(action+JSON.stringify(body,Object.keys(body).sort()))
    const repeated=tx(()=>{
      const earlier=prior.get(owner,op)
      if(earlier){
        if(earlier.signature!==hash)fail(409,'内容已变化，请核对上一次的提交结果。','operationId')
        return true
      }
      throttle('discussion:'+owner,75)
      const scope=write(owner,action,body)
      bump.run(scope)
      if(now()>=pruneAt){
        db.prepare('DELETE FROM community_writes WHERE created<?').run(now()-90*86400000)
        pruneAt=now()+86400000
      }
      db.prepare('INSERT INTO community_writes VALUES (?,?,?,?)').run(owner,op,hash,now())
      return false
    })
    return send(200,{repeated,...(action==='profile'?mine(owner):board(owner,body.lesson,view))})
  }
}
