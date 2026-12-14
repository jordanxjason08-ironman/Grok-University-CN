import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {mkdtemp, mkdir, rm, writeFile, symlink, chmod} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openMedia,loadReceipts,videoOrigin} from '../server/media.mjs'

test('媒体校验凭据不存在、可被其他用户改写或为软链接时不跳过原始校验',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'course-receipt-'))
  t.after(()=>rm(dir,{force:true,recursive:true}))
  const name=join(dir,'verified.json')
  assert.equal((await loadReceipts(name)).size,0)
  await writeFile(name,'["revision"]')
  await chmod(name,0o666)
  assert.equal((await loadReceipts(name)).size,0)
  await chmod(name,0o600)
  assert.equal((await loadReceipts(name)).size,process.getuid()===0?1:0)
  await symlink(name,name+'.link')
  assert.equal((await loadReceipts(name+'.link')).size,0)
})

test('只有白名单内的 MP4 可以切换到独立分发域名，地址带文件摘要且不携带查询参数',async t=>{
  const site='https://courses.example.com',cdn='https://video.example.com'
  assert.equal(videoOrigin(undefined,site),'')
  for(const value of [site,'http://video.example.com',cdn+':443',cdn+'/',cdn+'?v=1',cdn+'#frag',
    'https://a@video.example.com','https://127.0.0.1','https://bad domain','https://localhost']){
    assert.throws(()=>videoOrigin(value,site),/独立的 HTTPS 视频域名/)
  }
  const directory=await mkdtemp(join(tmpdir(),'course-cdn-'))
  const text='1\n00:00:00,000 --> 00:00:01,000\n你好\n'
  await writeFile(join(directory,'file.srt'),text)
  const sha256=createHash('sha256').update(text).digest('hex')
  const files={'21B':{assets:{'zh.vtt':{path:'file.srt',sha256,bytes:Buffer.byteLength(text)},'en-hd.mp4':{sha256}}}}
  const app=createServer(openMedia({directory,files,cdn}))
  await new Promise((ok,fail)=>app.listen(0,'127.0.0.1',ok).on('error',fail))
  t.after(async()=>{
    await new Promise(end=>app.close(end))
    await rm(directory,{force:true,recursive:true})
  })
  const get=(name,method='GET')=>fetch('http://127.0.0.1:'+app.address().port+'/media/21B/'+name,
    {method,headers:{Range:'bytes=0-1'},redirect:'manual'})
  for(const method of ['GET','HEAD']){
    const r=await get('en-hd.mp4?parameter=ignored',method)
    assert.equal(r.status,307)
    assert.equal(r.headers.get('location'),cdn+'/media/21B/'+sha256+'/en-hd.mp4')
    assert.equal(r.headers.get('referrer-policy'),'no-referrer')
    assert.match(r.headers.get('cache-control'),/no-store/)
  }
  assert.equal((await get('en-hd.mp4','POST')).status,405)
  assert.equal((await get('no.mp4')).status,404)
  assert.match(await (await get('zh.vtt')).text(),/^WEBVTT/)
})

test('媒体服务只读取已校验的清单文件，支持浏览器拖动、字幕和缺片恢复',async t=>{
  const work=await mkdtemp(join(tmpdir(),'course-media-'))
  const directory=join(work,'archive')
  await mkdir(directory)
  const asset=(path,data)=>({path,bytes:Buffer.byteLength(data),sha256:createHash('sha256').update(data).digest('hex')})
  const content='0123456789'
  const sub='1\r\n00:00:00,000 --> 00:00:01,234\r\nA < B & C\r\n\r\n'
  const files={'01':{assets:{
    'zh.mp4':asset('01 中文.mp4',content),'zh.vtt':asset('01.srt',sub),
    'en.mp4':asset('01 原声.mp4',content),'en.vtt':asset('link.srt',sub)
  }}}
  const movie=join(directory,'01 中文.mp4')
  await writeFile(movie,content)
  await writeFile(join(directory,'01.srt'),sub)
  await writeFile(join(work,'outside.srt'),sub)
  await symlink(join(work,'outside.srt'),join(directory,'link.srt'))
  const app=createServer(openMedia({directory,files}))
  await new Promise((ok,fail)=>app.listen(0,'127.0.0.1',ok).on('error',fail))
  t.after(async()=>{
    await new Promise(resolve=>app.close(resolve))
    await rm(work,{recursive:true,force:true})
  })
  const get=(name='zh.mp4',headers={},method='GET',id='01')=>fetch('http://127.0.0.1:'+app.address().port+'/media/'+id+'/'+name,
    {headers,method,signal:AbortSignal.timeout(3000)})
  const head=await get('zh.mp4',{},'HEAD')
  assert.equal(head.status,200)
  assert.equal(head.headers.get('content-type'),'video/mp4')
  assert.equal(head.headers.get('content-length'),'10')
  assert.equal(head.headers.get('accept-ranges'),'bytes')
  assert.equal(await head.text(),'')
  const etag=head.headers.get('etag')
  assert.equal((await get('zh.mp4',{'If-None-Match':etag})).status,304)
  assert.equal(await (await get('zh.mp4',{Range:'bytes=0-1','If-Range':'"old"'})).text(),content)
  for(const [value,start,end] of [['0-1',0,1],['3-',3,9],['6-20',6,9],['-4',6,9],['4-4',4,4]]) {
    const response=await get('zh.mp4',{Range:'bytes='+value,'If-Range':etag})
    assert.equal(response.status,206)
    assert.equal(response.headers.get('content-range'),`bytes ${start}-${end}/10`)
    assert.equal(await response.text(),content.slice(start,end+1))
  }
  for(const invalid of ['10-','-','2-1','-0','3-x','1-2,5-7']) {
    const r=await get('zh.mp4',{Range:'bytes='+invalid})
    assert.equal(r.status,416)
    assert.equal(r.headers.get('content-range'),'bytes */10')
  }
  const vtt=await get('zh.vtt')
  assert.match(vtt.headers.get('content-type'),/^text\/vtt/)
  assert.equal(await vtt.text(),'WEBVTT\n\n00:00:00.000 --> 00:00:01.234\nA &lt; B &amp; C\n')
  assert.equal((await get('zh.mp4',{},'POST')).status,405)
  for(const path of ['01.srt','%2e%2e%2Foutside.srt','en.mp4','en.vtt','zh-hd.mp4','constructor','制作数据.json']) {
    assert.equal((await get(path)).status,404,path)
  }
  await writeFile(movie,'9876543210')
  assert.equal((await get()).status,503)
  await writeFile(movie,'short')
  assert.equal((await get()).status,503)
  await writeFile(movie,content)
  const restored=await Promise.all(Array.from({length:4},async()=>await (await get()).text()))
  assert.deepEqual(restored,Array(4).fill(content))
  const web=directory+'-Web'
  await mkdir(web)
  const streamFile=join(web,'stream.json')
  const lite={source:files['01'].assets['zh.mp4'].sha256}
  for(const lang of ['zh','en']) {
    const filename='01-'+lang+'-lite.mp4'
    lite[lang]=asset('ignored.mp4','lite-'+lang)
    await writeFile(join(web,filename),'lite-'+lang)
  }
  assert.equal((await get('zh-lite.mp4')).status,404)
  await writeFile(streamFile,JSON.stringify({'01':lite}))
  for(const lang of ['zh','en']) {
    const res=await get(lang+'-lite.mp4',{Range:'bytes=5-'})
    assert.equal(res.status,206)
    assert.equal(res.headers.get('etag'),'"'+lite[lang].sha256+'"')
    assert.equal(await res.text(),lang)
  }
  assert.equal((await get('zh-lite.mp4',{},'GET','02')).status,404)
  assert.equal((await get('zh-avc.mp4')).status,404)
  await writeFile(join(web,'01-zh-lite.mp4'),'invalid')
  assert.equal((await get('zh-lite.mp4')).status,503)
  await writeFile(streamFile,JSON.stringify({'01':{...lite,source:'stale'}}))
  assert.equal((await get('en-lite.mp4')).status,404)
  for(const id of ['24','25','26','27']) {
    const source=asset(id+'.mp4','source-'+id)
    files[id]={av1:id!=='25',assets:{'zh.mp4':source}}
    const receipt={source:source.sha256}
    for(const lang of ['zh','en']) {
      const file=id+'-'+lang+'.mp4'
      receipt[lang]=asset(file,id+lang)
      await writeFile(join(web,file),id+lang)
    }
    const proof=join(web,id+'.json')
    await writeFile(proof,JSON.stringify(receipt))
    for(const lang of ['zh','en']) {
      const res=await get(lang+'-avc.mp4',{},'GET',id)
      if(id==='25')assert.equal(res.status,404)
      else assert.equal(await res.text(),id+lang)
    }
    await writeFile(proof,JSON.stringify({...receipt,source:files['01'].assets['zh.mp4'].sha256}))
    assert.equal((await get('zh-avc.mp4',{},'GET',id)).status,404)
  }
})

test('朗读只提供指定章节和语种。分段、末尾、失败回源与视频隔离',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'course-audio-'))
  const data=Buffer.from('example sound')
  const sha256=createHash('sha256').update(data).digest('hex')
  await mkdir(join(dir,'01'))
  await writeFile(join(dir,'01/en.mp3'),data)
  const media=openMedia({files:{},audioDirectory:dir,audioFiles:{'01/en.mp3':{sha256,bytes:data.length}},
    cdn:'https://media.example.test',delivery:async key=>'https://media.example.test'+key,
    edgeDelivery:async key=>'https://edge.example.test'+key})
  const app=createServer(media)
  await new Promise((ok,fail)=>app.listen(0,'127.0.0.1',ok).on('error',fail))
  t.after(async()=>{
    app.closeAllConnections()
    await new Promise(end=>app.close(end))
    await rm(dir,{force:true,recursive:true})
  })
  const get=(file,range='bytes=0-1',method='GET')=>fetch('http://127.0.0.1:'+app.address().port+'/media/audio/'+file,
    {headers:{Range:range},method,redirect:'manual',signal:AbortSignal.timeout(2500)})
  const key='/media/audio/01/'+sha256+'/en.mp3'
  assert.equal((await get('01/en.mp3?cdn=1')).headers.get('location'),'https://edge.example.test'+key)
  assert.equal((await get('01/en.mp3')).headers.get('location'),'https://media.example.test'+key)
  const file='01/en.mp3?fallback=1'
  const first=await get(file)
  assert.equal(first.status,206)
  assert.equal(first.headers.get('content-type'),'audio/mpeg')
  assert.equal(await first.text(),'ex')
  const head=await get(file,'bytes=2-6','HEAD')
  assert.equal(head.headers.get('content-range'),'bytes 2-6/13')
  assert.equal(await head.text(),'')
  assert.equal(await (await get(file,'bytes=-5')).text(),'sound')
  assert.equal((await get(file,'bytes=30-31')).status,416)
  for(const path of ['01/zh.mp3','01/en.mp4','01/en-lite.mp3','01/source.json','01/other.mp3','12/en.mp3']){
    assert.equal((await get(path)).status,404)
  }
  await writeFile(join(dir,'01/en.mp3'),Buffer.alloc(data.length))
  assert.equal((await get(file)).status,503)
})
