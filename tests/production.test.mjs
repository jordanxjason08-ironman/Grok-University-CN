import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {openApi} from '../server/api.mjs'

const origin='https://courses.example.test'

async function fixture(t,{unix=false,limit=40}={}) {
  const dir=mkdtempSync(join(tmpdir(),'course-origin-'))
  let time=Date.now()
  const api=openApi({filename:':memory:',publicOrigin:origin,unixProxy:unix,limit,now:()=>time})
  const server=createServer(api.handle)
  t.after(async()=>{
    if(server.listening)await new Promise(done=>server.close(done))
    api.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const socketPath=join(dir,'course.sock')
  await new Promise((done,fail)=>{
    server.on('error',fail)
    if(unix)server.listen(socketPath,done)
    else server.listen(0,'127.0.0.1',done)
  })
  const target=unix?{socketPath}:{host:'127.0.0.1',port:server.address().port}
  function send(path,body,extra={}) {
    const headers={origin,'content-type':'application/json','x-course-client':'1',...extra}
    if(headers.origin===null)delete headers.origin
    return new Promise((resolve,reject)=>{
      const req=request({...target,path:'/api/'+path,method:body?'POST':'GET',headers,agent:false,
        signal:AbortSignal.timeout(5000)},res=>{
        let raw=''
        res.setEncoding('utf8')
        res.on('data',s=>{raw+=s})
        res.on('end',()=>{
          try {resolve({status:res.statusCode,headers:res.headers,data:JSON.parse(raw)})}
          catch {reject(new Error('课程接口没有返回 JSON'))}
        })
        res.on('error',reject)
      })
      req.on('error',reject)
      req.end(body?JSON.stringify(body):undefined)
    })
  }
  return {send,advance:()=>{time+=60000}}
}

test('正式站只接受本站写入，访客可读取会话状态，账号响应不缓存',async t=>{
  const {send}=await fixture(t)
  const guest=await send('me',null,{origin:null})
  assert.equal(guest.status,200)
  assert.equal(guest.data.user,null)
  assert.equal(guest.headers['cache-control'],'no-store')
  for (const extra of [{origin:null},{origin:'https://other.example.test'},{'sec-fetch-site':'cross-site'}]) {
    const res=await send('logout',{},extra)
    assert.equal(res.status,403)
    assert.match(res.data.message,/本站页面重新操作/)
    assert.ok(!res.headers['set-cookie'])
  }
  const large=await send('register',{email:'a'.repeat(8192)})
  assert.equal(large.status,413)
  assert.match(large.data.message,/过长.*缩短/)
})

test('HTTPS 会话只属于网站主机，重复的会话标识不能选中账号，退出立即撤销',async t=>{
  const {send}=await fixture(t)
  const reg=await send('register',{email:'learner@example.test',password:randomUUID()})
  assert.equal(reg.status,200)
  const raw=reg.headers['set-cookie'][0]
  assert.ok(raw.startsWith('__Host-grok_cn_session='))
  for(const value of ['Secure','HttpOnly','Path=/','SameSite=Lax'])assert.ok(raw.split('; ').includes(value))
  assert.ok(!/domain=/i.test(raw))
  const cookie=raw.split(';')[0]
  const me=await send('me',null,{cookie,origin:null})
  assert.equal(me.data.user.id,reg.data.user.id)
  for (const different of [cookie.slice(7),cookie+'; '+cookie]) {
    const res=await send('progress',null,{cookie:different})
    assert.equal(res.status,401)
    assert.match(res.data.message,/重新登录/)
  }
  const logout=await send('logout',{},{cookie})
  assert.equal(logout.status,200)
  assert.ok(logout.headers['set-cookie'][0].startsWith('__Host-grok_cn_session=;'))
  assert.equal((await send('progress',null,{cookie})).status,401)
})

test('仅专用 Unix 套接字接收代理传来的客户端地址，访客各自限流，到期恢复',async t=>{
  const {send,advance}=await fixture(t,{unix:true,limit:1})
  const one={'x-real-ip':'192.0.2.10'},two={'x-real-ip':'192.0.2.11'}
  assert.equal((await send('login',{})).status,503)
  const first=await send('login',{},one)
  assert.equal(first.status,422)
  assert.equal(first.data.field,'email')
  assert.match(first.data.message,/请填写邮箱/)
  const repeat=await send('login',{},one)
  assert.equal(repeat.status,429)
  assert.match(repeat.data.message,/一分钟后重试/)
  assert.equal((await send('login',{},two)).status,422)
  advance()
  assert.equal((await send('login',{},one)).status,422)
})

test('本机 TCP 连接忽略外部传入的代理地址',async t=>{
  const {send}=await fixture(t,{limit:1})
  assert.equal((await send('login',{}, {'x-real-ip':'192.0.2.10'})).status,422)
  assert.equal((await send('login',{}, {'x-real-ip':'192.0.2.11'})).status,429)
})
