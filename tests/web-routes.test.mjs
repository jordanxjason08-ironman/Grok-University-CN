import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:http'
import {realpathSync,mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {routeFrom} from '../site/src/routes.mjs'
import {serveStatic} from '../server/static.mjs'
import {compressStatic} from '../tools/compress-static.mjs'

test('旧书签、媒体模式及安全的登录返回地址与独立网址一致',()=>{
  const read=x=>routeFrom(new URL(x,'https://learn.test'))
  assert.equal(read('/#/home'),'/')
  assert.equal(read('/en/'),'/')
  assert.equal(read('/en/#/catalog'),'/catalog')
  assert.equal(read('/en/learn/ai-foundations/intro-to-ai-models?view=read'),'/learn/ai-foundations/intro-to-ai-models?view=read')
  for(const route of ['/glossary','/faq','/learning-paths']){
    assert.equal(read('/en'+route),route)
    const login='/account/login?from='+encodeURIComponent(route)
    assert.equal(read('/en'+login),login)
  }
  assert.equal(read('/en/other'),'/not-found')
  assert.equal(read('/#/course/ai-adoption-maturity-model'),'/learn/ai-adoption-maturity-model/main')
  assert.equal(read('/catalog/grok-bot?utm_source=google'),'/catalog/grok-bot')
  assert.equal(read('/#/learn/ai-foundations/intro-to-ai-models?view=video'),'/learn/ai-foundations/intro-to-ai-models?view=video')
  assert.equal(read('/learn/ai-foundations/intro-to-ai-models?view=read#section-2'),'/learn/ai-foundations/intro-to-ai-models?view=read')
  assert.equal(read('/#/account/login?from=%2Fcourse%2Fai-foundations'),'/account/login?from=%2Fcourse%2Fai-foundations')
  assert.equal(read('/account/login?from=https://other.test'),'/account/login')
  assert.equal(read('/#//other.test'),'/not-found')
  assert.equal(read('/learn/course/lesson?view=xyz'),'/learn/course/lesson')
})
test('静态站只开放合法路径，规范化目录和文章，账号页面禁止索引',async t=>{
  const folder=realpathSync(mkdtempSync(join(tmpdir(),'grok-routes-')))
  const dist=join(folder,'dist')
  mkdirSync(join(dist,'catalog'),{recursive:true})
  for(const [file,body] of [['index.html','home'],['catalog/index.html','public'],['account-shell.html','private'],
    ['sitemap.xml','<urlset/>'],['robots.txt','User-agent: *'],['secret.txt','local'],['hidden.html','hidden']]){
    writeFileSync(join(dist,file),body)
  }
  compressStatic(folder)
  const server=createServer(serveStatic(dist))
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));rmSync(folder,{recursive:true,force:true})})
  const visit=url=>fetch('http://127.0.0.1:'+server.address().port+url,{redirect:'manual'})
  assert.equal(await (await visit('/catalog')).text(),'public')
  for(const url of ['/catalog/index.html','/catalog/','/catalog/?x=1','/course/ai-adoption-maturity-model']){
    const res=await visit(url)
    assert.equal(res.status,308)
    assert.equal(res.headers.get('location'),url.startsWith('/course/')?'/learn/ai-adoption-maturity-model/main':'/catalog'+(url.includes('?')?'?x=1':''))
  }
  for(const url of ['/secret.txt','/hidden.html','/catalog/no','/account-shell.html','/account/other','/ops/traffic','/not-found'])
    assert.equal((await visit(url)).status,404,url)
  assert.match((await visit('/robots.txt')).headers.get('content-type'),/^text\/plain/)
  assert.match((await visit('/sitemap.xml')).headers.get('content-type'),/^application\/xml/)
  const login=await visit('/account/login')
  assert.match(login.headers.get('x-robots-tag'),/noindex/)
  assert.equal(await login.text(),'private')
})
