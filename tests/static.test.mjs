import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {mkdirSync,mkdtempSync,realpathSync,rmSync,symlinkSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync,brotliDecompressSync} from 'node:zlib'
import {compressStatic} from '../tools/compress-static.mjs'
import {serveStatic} from '../server/static.mjs'

test('发布前预压缩。浏览器协商编码，按版本复用图片和脚本，旧客户端与直接预览保持可用',async t=>{
  const release=realpathSync(mkdtempSync(join(tmpdir(),'grok-static-')))
  const root=join(release,'dist')
  mkdirSync(join(root,'assets'),{recursive:true})
  const source='const course="Grok 大学";\n'.repeat(800)
  writeFileSync(join(root,'assets/bundle.js'),source)
  writeFileSync(join(root,'index.html'),'<h1>Grok 大学</h1>')
  writeFileSync(join(root,'cover.png'),'image')
  const original=serveStatic(root)
  const sizes=compressStatic(release)
  assert.ok(sizes.raw>sizes.gzip && sizes.raw>sizes.br)
  const packed=serveStatic(root)
  let bundled=true
  const server=createServer((req,res)=>(bundled?packed:original)(req,res))
  await new Promise((ok,fail)=>server.listen(0,'127.0.0.1',ok).on('error',fail))
  t.after(async()=>{
    await new Promise(done=>server.close(done))
    rmSync(release,{recursive:true,force:true})
  })
  function get(path,accept='',tag='',method='GET'){
    return new Promise((ok,fail)=>{
      const headers={'Accept-Encoding':accept,'If-None-Match':tag}
      const req=request({host:'127.0.0.1',port:server.address().port,path,headers,method,signal:AbortSignal.timeout(4000)},res=>{
        const chunks=[]
        res.on('data',d=>chunks.push(d))
        res.on('error',fail)
        res.on('end',()=>ok({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))
      })
      req.on('error',fail)
      req.end()
    })
  }
  const main='/assets/bundle.js'
  const first=await get(main,'gzip, deflate, br, zstd')
  assert.equal(first.status,200)
  assert.equal(first.headers['content-encoding'],'br')
  assert.equal(first.headers.vary,'Accept-Encoding')
  assert.equal(brotliDecompressSync(first.body).toString(),source)
  assert.match(first.headers['cache-control'],/immutable/)
  const head=await get(main,'br','','HEAD')
  assert.equal(head.body.length,0)
  assert.equal(Number(head.headers['content-length']),first.body.length)
  const cached=await get(main,'br','"unrelated", W/'+first.headers.etag)
  assert.equal(cached.status,304)
  assert.equal(cached.body.length,0)
  assert.equal(cached.headers.vary,'Accept-Encoding')
  const gzip=await get(main,'br;q=0.2,gzip;q=1',first.headers.etag)
  assert.equal(gzip.status,200)
  assert.equal(gzip.headers['content-encoding'],'gzip')
  assert.equal(gunzipSync(gzip.body).toString(),source)
  for(const enc of ['','gzip;q=0,br;q=0','br;q=0.4, identity','unrelated']){
    const raw=await get(main,enc,gzip.headers.etag)
    assert.equal(raw.status,200)
    assert.equal(raw.headers['content-encoding'],undefined)
    assert.equal(raw.body.toString(),source)
  }
  const image=await get('/cover.png','br')
  assert.equal(image.headers['content-encoding'],undefined)
  assert.equal((await get('/cover.png','',image.headers.etag)).status,304)
  assert.equal((await get('/')).headers['cache-control'],'no-cache')
  assert.equal((await get('/encoded/index.json')).status,404)
  assert.equal((await get(main,'br','','POST')).status,404)
  writeFileSync(join(root,'extra.js'),'unpublished')
  assert.equal((await get('/extra.js')).status,404)
  const hash=JSON.parse(readFileSync(join(release,'encoded/index.json')))['assets/bundle.js'].sha
  unlinkSync(join(release,'encoded',hash+'.br'))
  assert.equal((await get(main,'br')).body.toString(),source)
  bundled=false
  assert.equal((await get(main,'br')).body.toString(),source)
  symlinkSync(join(root,'extra.js'),join(root,'link.js'))
  assert.equal((await get('/link.js')).status,404)
})

test('缺少预渲染文件时不误发首页',async t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'grok-missing-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  mkdirSync(join(root,'en'))
  writeFileSync(join(root,'index.html'),'<head><link rel="stylesheet" href="/assets/site.css"><link rel="canonical" href="/"></head>Home')
  writeFileSync(join(root,'en/index.html'),'English home')
  const server=createServer(serveStatic(root))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const get=path=>fetch('http://127.0.0.1:'+server.address().port+path,{signal:AbortSignal.timeout(3000)})
  for(const path of ['/catalog','/en/catalog','/course/unknown']){
    const res=await get(path)
    assert.equal(res.status,404,path)
    const html=await res.text()
    assert.match(html,/href="\/assets\/site.css"/)
    assert.doesNotMatch(html,/canonical/)
  }
})
