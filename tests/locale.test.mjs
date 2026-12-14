import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtempSync,mkdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {languageFor} from '../server/locale.mjs'
import {serveStatic} from '../server/static.mjs'
import {compressStatic} from '../tools/compress-static.mjs'

test('自动语言使用连接来源、离线双栈地区库和浏览器候选语言。手动偏好优先',()=>{
  const lang=(ip,other={})=>languageFor({socket:{remoteAddress:ip},headers:other})
  for(const ip of ['223.5.5.5','::ffff:223.5.5.5','2400:3200::1','203.198.7.2','168.95.1.1']){
    assert.equal(lang(ip,{'accept-language':'en','x-real-ip':'8.8.8.8'}),'zh')
    assert.equal(lang(ip,{cookie:'a=1; grok_language=en; b=2'}),'en')
  }
  for(const ip of ['8.8.8.8','2001:4860:4860::8888','1.1.1.1']){
    assert.equal(lang(ip,{'accept-language':'zh-CN','x-forwarded-for':'223.5.5.5'}),'en')
    assert.equal(lang(ip,{cookie:'grok_language=zh'}),'zh')
  }
  const req={socket:{},headers:{'x-real-ip':'8.8.8.8','accept-language':'zh-CN'}}
  assert.equal(languageFor(req,null,true),'en')
  assert.equal(languageFor(req,null,false),'zh')
  assert.equal(languageFor({...req,headers:{cookie:'grok_language=zh'}},'en',true),'en')
  assert.equal(lang('10.0.0.2',{'accept-language':'fr, zh-Hant;q=0.6, en-US;q=0.8'}),'en')
  assert.equal(lang('192.0.2.1',{'accept-language':'en;q=0','cookie':'other_grok_language=en'}),'zh')
  assert.equal(lang('127.0.0.1',{'accept-language':'en'}),'zh')
})

test('同一个地址按语言提供独立静态页。共享缓存不能混用账号、地区或上一个语言的 ETag',async t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'locale-')))
  for(const prefix of ['','en/']){
    const dir=join(root,'dist',prefix)
    mkdirSync(dir,{recursive:true})
    for(const file of ['account-shell.html','index.html'])writeFileSync(join(dir,file),(prefix||'zh/').repeat(500))
  }
  compressStatic(root)
  const server=createServer(serveStatic(join(root,'dist')))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(root,{force:true,recursive:true})})
  const get=(path,headers={})=>fetch('http://127.0.0.1:'+server.address().port+path,{headers,signal:AbortSignal.timeout(3000)})
  const zh=await get('/',{'x-real-ip':'8.8.8.8'})
  assert.equal(zh.headers.get('content-language'),'zh-CN')
  assert.match(await zh.text(),/^zh/)
  const en=await get('/',{cookie:'grok_language=en','if-none-match':zh.headers.get('etag')})
  assert.equal(en.status,200)
  assert.equal(en.headers.get('content-language'),'en')
  assert.match(en.headers.get('cache-control'),/private/)
  assert.match(en.headers.get('vary'),/Cookie, Accept-Language/)
  assert.match(await en.text(),/^en/)
  const account=await get('/account/login?lang=en')
  assert.match(account.headers.get('x-robots-tag'),/noindex/)
  assert.match(await account.text(),/^en/)
  assert.match(await (await get('/?lang=zh',{cookie:'grok_language=en'})).text(),/^zh/)
  assert.equal((await get('/en/index.html')).status,404)
  assert.equal((await get('/?lang=../../other')).status,200)
})
