import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdtempSync,mkdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {languageFor} from '../server/locale.mjs'
import {serveStatic} from '../server/static.mjs'
import {compressStatic} from '../tools/compress-static.mjs'

test('显式自动模式使用连接来源、离线双栈地区库和浏览器候选语言，忽略旧版偏好',()=>{
  const lang=(ip,other={})=>languageFor({socket:{remoteAddress:ip},headers:other})
  for(const ip of ['223.5.5.5','::ffff:223.5.5.5','2400:3200::1','203.198.7.2','168.95.1.1']){
    assert.equal(lang(ip,{'accept-language':'en','x-real-ip':'8.8.8.8'}),'zh')
    assert.equal(lang(ip,{cookie:'a=1; grok_language=en; b=2'}),'zh')
  }
  for(const ip of ['8.8.8.8','2001:4860:4860::8888','1.1.1.1']){
    assert.equal(lang(ip,{'accept-language':'zh-CN','x-forwarded-for':'223.5.5.5'}),'en')
    assert.equal(lang(ip,{cookie:'grok_language=zh'}),'en')
  }
  const req={socket:{},headers:{'x-real-ip':'8.8.8.8','accept-language':'zh-CN'}}
  assert.equal(languageFor(req,true),'en')
  assert.equal(languageFor(req,false),'zh')
  assert.equal(lang('10.0.0.2',{'accept-language':'fr, zh-Hant;q=0.6, en-US;q=0.8'}),'en')
  assert.equal(lang('192.0.2.1',{'accept-language':'en;q=0','cookie':'other_grok_language=en'}),'zh')
  assert.equal(lang('127.0.0.1',{'accept-language':'en'}),'zh')
})

async function editions(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'locale-')))
  for(const prefix of ['','en/']){
    const dir=join(root,'dist',prefix)
    mkdirSync(dir,{recursive:true})
    for(const file of ['account-shell.html','index.html'])writeFileSync(join(dir,file),(prefix||'zh/').repeat(500))
    for(const page of ['faq','glossary','learning-paths']){
      mkdirSync(join(dir,page))
      writeFileSync(join(dir,page,'index.html'),(prefix||'zh/')+page)
    }
  }
  writeFileSync(join(root,'dist','llms.txt'),'# Site')
  compressStatic(root)
  const server=createServer(serveStatic(join(root,'dist')))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));rmSync(root,{force:true,recursive:true})})
  return (path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+path,
    {headers,method,redirect:'manual',signal:AbortSignal.timeout(3000)})
}

test('公开网址只按路径选择中英文，浏览器偏好与代理地址不影响内容和缓存',async t=>{
  const get=await editions(t)
  const zh=await get('/',{'x-real-ip':'8.8.8.8',cookie:'grok_language=en','accept-language':'en'})
  assert.equal(zh.headers.get('content-language'),'zh-CN')
  assert.match(await zh.text(),/^zh/)
  const en=await get('/en/',{cookie:'grok_language=zh','accept-language':'zh','if-none-match':zh.headers.get('etag')})
  assert.equal(en.status,200)
  assert.equal(en.headers.get('content-language'),'en')
  assert.match(en.headers.get('cache-control'),/private/)
  assert.equal(en.headers.get('vary'),'Accept-Encoding')
  assert.match(await en.text(),/^en/)
  assert.equal((await get('/en/',{'if-none-match':en.headers.get('etag')})).status,304)
  const account=await get('/en/account/login')
  assert.match(account.headers.get('x-robots-tag'),/noindex/)
  assert.match(await account.text(),/^en/)
  for(const page of ['faq','glossary','learning-paths']){
    assert.equal(await (await get('/'+page)).text(),'zh/'+page)
    assert.equal(await (await get('/en/'+page)).text(),'en/'+page)
  }
  assert.match(await (await get('/?lang=../../other')).text(),/^zh/)
  const llms=await get('/llms.txt')
  assert.match(llms.headers.get('content-type'),/^text\/plain/)
  assert.equal(await llms.text(),'# Site')
  for(const path of ['/en/llms.txt','/en/robots.txt','/en/sitemap.xml','/en/account-shell.html','/en/api/session']){
    assert.equal((await get(path)).status,404,path)
  }
})

test('旧语言参数、文章别名和斜线一次跳转到规范路径，保留视频模式、来源及登录返回地址',async t=>{
  const get=await editions(t)
  for(const [path,dest] of [
    ['/?lang=zh','/'],['/?lang=en','/en/'],['/en','/en/'],['/en/index.html','/en/'],
    ['/home?lang=en&ref=x','/en/?ref=x'],['/en/home?lang=zh','/'],
    ['/en/catalog/index.html?utm_source=google','/en/catalog?utm_source=google'],
    ['/en/course/ai-adoption-maturity-model/','/en/learn/ai-adoption-maturity-model/main'],
    ['/learn/ai-foundations/intro-to-ai-models/?view=read&lang=en&ref=1&ref=2','/en/learn/ai-foundations/intro-to-ai-models?view=read&ref=1&ref=2'],
    ['/account/login?lang=en&from=%2Flearn%2Fx%2Fy','/en/account/login?from=%2Flearn%2Fx%2Fy'],
    ['/en/faq/?lang=zh&lang=en','/faq']
  ]){
    const res=await get(path)
    assert.equal(res.status,308,path)
    assert.equal(res.headers.get('location'),dest,path)
    if(path.startsWith('/account'))assert.match(res.headers.get('x-robots-tag'),/noindex/)
  }
  const auto=await get('/en/faq?lang=auto&ref=1',{cookie:'grok_language=en','x-real-ip':'8.8.8.8'})
  assert.equal(auto.status,302)
  assert.equal(auto.headers.get('location'),'/faq?ref=1')
  assert.equal(auto.headers.get('cache-control'),'private, no-store')
})

test('中英文缺页提供同语种的导航，响应仍为 404 且不索引、不回显用户输入',async t=>{
  const get=await editions(t)
  for(const prefix of ['','/en']){
    const path=prefix+'/learn/unknown/unknown?x=untrusted'
    const res=await get(path)
    assert.equal(res.status,404)
    assert.match(res.headers.get('x-robots-tag'),/noindex/)
    assert.equal(res.headers.get('content-language'),prefix?'en':'zh-CN')
    assert.match(res.headers.get('content-type'),/^text\/html/)
    const html=await res.text()
    assert.ok(html.includes(prefix?'Page not found':'找不到这个页面'))
    assert.ok(html.includes('href="'+prefix+'/catalog"')&&html.includes('href="'+prefix+'/"'))
    assert.doesNotMatch(html,/untrusted|canonical|<script/)
    const head=await get(path,{},'HEAD')
    assert.equal(head.status,404)
    assert.equal(Number(head.headers.get('content-length')),Buffer.byteLength(html))
    assert.equal(await head.text(),'')
  }
})
