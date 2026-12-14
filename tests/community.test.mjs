import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openApi} from '../server/api.mjs'
import library from '../content/zh-CN/library.json' with {type:'json'}

const course=library.find(c=>c.slug==='ai-foundations')
const [lesson,next]=course.sections.flatMap(s=>s.lessons.map(l=>l.id))
const origin='https://course.example.test'
const board='community/board/'+lesson
const profile='community/profile'
const question=board+'?view=question'
const chat=board+'?view=chat'

async function fixture(t){
  const folder=mkdtempSync(join(tmpdir(),'course-community-'))
  const filename=join(folder,'test.sqlite')
  let time=Date.now(),api
  const start=()=>{api=openApi({publicOrigin:origin,filename,now:()=>time})}
  start()
  const server=createServer((req,res)=>api.handle(req,res))
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).on('error',reject))
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve))
    api.close()
    rmSync(folder,{recursive:true,force:true})
  })
  function client(){
    let cookie='',uid
    function http(path,body,headers={}){
      return fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
        method:body?path.startsWith('progress/')?'PUT':'POST':'GET',
        headers:{cookie,origin,'content-type':'application/json','x-course-client':'1',...headers},
        signal:AbortSignal.timeout(5000),body:body&&JSON.stringify(body)})
    }
    async function read(path,body,expected=200,headers={}){
      const res=await http(path,body,headers)
      assert.equal(res.status,expected,path)
      assert.equal(res.headers.get('cache-control'),'no-store')
      const sent=res.headers.get('set-cookie')
      if(sent)cookie=sent.split(';')[0]
      const data=await res.json()
      if(data.user)uid=data.user.id
      return data
    }
    return {http,read,get uid(){return uid},
      register:()=>read('register',{email:randomUUID()+'@example.invalid',password:randomUUID()}),
      write:(path,fields,expected,headers)=>read('community/'+path,
        {account:uid,operationId:randomUUID(),lesson,...fields},expected,headers)}
  }
  function restart(inspect){
    api.close()
    const db=new DatabaseSync(filename)
    try{inspect(db)}finally{db.close();start()}
  }
  return {a:client(),b:client(),guest:client(),restart,advance:()=>{time+=60001}}
}

test('正式站已有 v2 账号和进度兼容，个人资料只保留一张受登录保护的缩略图',async t=>{
  const {a,b,guest,restart}=await fixture(t)
  await a.register()
  await a.read('progress/'+lesson,{account:a.uid,expectedVersion:0,operationId:randomUUID(),position:0.4})
  // Recreate the exact pre-community account schema without copying a real database.
  restart(db=>{
    for(const table of ['posts','profiles','likes','writes','revisions'])db.exec('DROP TABLE community_'+table)
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,2)
  })
  assert.equal((await a.read('progress')).records[0].position,0.4)
  assert.deepEqual(await a.read(profile),{name:'新同学',ref:null,version:0})
  for(const path of ['trial/courses','trial/profile','trial/demo'])await guest.read(path,null,404)
  await a.read('trial/demo',{role:'lin'},404)
  for(const path of [profile,board,'community/avatar/missing']){
    assert.match((await guest.read(path,null,401)).message,/登录/)
  }
  await b.register()
  const crossed=await a.read(profile,null,403,{'X-Course-Account':b.uid})
  assert.equal(crossed.field,'account')
  assert.match((await a.write('profile',{version:0,name:'学员'},403,{origin:'https://other.example.test'})).message,/本站/)
  assert.match((await a.write('profile',{name:'a@example.com',version:0},422)).message,/不要填写邮箱/)
  assert.match((await a.write('profile',{name:'学员',version:0,avatar:'bad'},422)).message,/头像数据不完整/)
  assert.match((await a.write('profile',{name:'学员',version:0,avatar:'a'.repeat(40960)},413)).message,/头像数据过大/)
  const name='小禾'
  const fields={version:0,name,avatar:randomBytes(96*96*3).toString('base64'),operationId:randomUUID()}
  const first=await a.write('profile',fields)
  assert.equal(first.version,1)
  assert.equal((await a.write('profile',fields)).repeated,true)
  assert.match((await a.write('profile',{version:0,name:'修改'},409)).message,/另一窗口/)
  const path='community/avatar/'+first.ref
  assert.equal((await guest.http(path)).status,401)
  const img=await b.http(path)
  assert.equal(img.status,200)
  assert.match(img.headers.get('cache-control'),/private, no-store/)
  assert.equal(img.headers.get('content-type'),'image/png')
  const png=Buffer.from(await img.arrayBuffer())
  assert.ok(png.length>27000&&png.length<28000)
  assert.equal(png.readUInt32BE(16),96)
  assert.equal(png.readUInt32BE(20),96)
  assert.equal((await a.write('profile',{name:'小禾同学',version:1})).ref,first.ref)
  const second=await a.write('profile',{name,version:2,avatar:Buffer.alloc(96*96*3).toString('base64')})
  assert.notEqual(second.ref,first.ref)
  await b.read(path,null,404)
  restart(db=>{
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'trial_%'").get().n,0)
    assert.equal(db.prepare('SELECT count(avatar) n FROM community_profiles').get().n,1)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
  })
  assert.equal((await a.read(profile)).name,name)
  await a.write('profile',{name,version:3,avatar:null})
  await b.read('community/avatar/'+second.ref,null,404)
  await a.read('logout',{})
  await a.read(profile,null,401)
})

test('正式问答和聊天按章节分开，点赞按课程汇总，轮询、重试和撤回只改变对应内容',async t=>{
  const {a,b,guest}=await fixture(t)
  await Promise.all([a.register(),b.register()])
  const state=await b.read(question)
  const poll=question+'&since='+state.token
  assert.deepEqual(await b.read(poll),{unchanged:true})
  await guest.read(poll,null,401)
  assert.equal((await a.read(poll)).unchanged,undefined)
  const post={kind:'question',text:'模型\n怎么选？',operationId:randomUUID()}
  assert.equal((await b.write('post',{...post,account:a.uid},403)).field,'account')
  const [first,retry]=await Promise.all([a.write('post',post),a.write('post',post)])
  assert.equal(+first.repeated + +retry.repeated,1)
  assert.equal(first.questions.length,1)
  assert.equal((await a.write('post',{...post,text:'不同内容'},409)).field,'operationId')
  const list=await b.read(poll)
  assert.equal(list.questions[0].mine,false)
  assert.equal(list.questions[0].body,post.text)
  assert.equal(list.questions[0].defaultName,true)
  const parent=list.questions[0].id
  for(const privateValue of ['email','owner','@example.invalid',a.uid,b.uid,'demo'])assert.ok(!JSON.stringify(list).includes(privateValue))
  const q=question+'&since='+list.token
  const message=await a.write('post?view=chat',{kind:'chat',text:'我在看第一节'})
  assert.deepEqual(message.questions,[])
  assert.deepEqual(await b.read(q),{unchanged:true})
  assert.equal((await b.read(chat)).chat[0].body,'我在看第一节')
  await a.write('profile',{name:'小禾',version:0})
  const renamed=(await b.read(q)).questions[0]
  assert.equal(renamed.name,'小禾')
  assert.equal(renamed.defaultName,undefined)
  const answer={kind:'reply',parent,text:'试着给出例子。'}
  assert.equal((await b.write('post',{...answer,lesson:next},404)).field,'parent')
  const replied=await b.write('post?view=question',answer)
  assert.equal(replied.questions[0].replies[0].mine,true)
  assert.deepEqual(replied.chat,[])
  assert.match((await b.write('remove',{id:parent},404)).message,/不属于你/)
  const nextPath='community/board/'+next
  const before=await b.read(nextPath)
  assert.deepEqual(before.questions,[])
  await a.write('like',{liked:true})
  const after=await b.read(nextPath+'?since='+before.token)
  assert.equal(after.likes,1)
  assert.equal(after.liked,false)
  assert.equal((await a.write('like',{liked:true})).likes,1)
  assert.equal((await a.write('like',{liked:false})).likes,0)
  const removed=await a.write('remove',{id:parent})
  assert.equal(removed.questions[0].body,'')
  assert.equal(removed.questions[0].name,'')
  assert.equal(removed.questions[0].replies[0].body,answer.text)
  assert.equal((await b.write('post',answer,404)).field,'parent')
  assert.deepEqual((await b.write('remove',{id:replied.questions[0].replies[0].id})).questions,[])
})

test('正式站限制短时间内连续提问，重复确认、其他账号和下一分钟不受影响',async t=>{
  const {a,b,advance}=await fixture(t)
  await Promise.all([a.register(),b.register()])
  const submitted={kind:'question',text:'第一个问题',operationId:randomUUID()}
  await a.write('post',submitted)
  for(let i=1;i<8;i++)await a.write('post',{kind:'question',text:'其他问题 '+i})
  const fresh={kind:'question',text:'继续提问'}
  assert.match((await a.write('post',fresh,429)).message,/一分钟后重试/)
  assert.equal((await a.write('post',submitted)).repeated,true)
  assert.equal((await b.write('post',fresh)).questions.length,9)
  advance()
  assert.equal((await a.write('post',fresh)).questions.length,10)
})
