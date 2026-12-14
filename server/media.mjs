import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {open, readFile, realpath} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve, sep} from 'node:path'
import {pipeline} from 'node:stream/promises'
import archive from './video-files.json' with {type:'json'}
import narrationFiles from './narration-files.json' with {type:'json'}

const mediaRoot = fileURLToPath(new URL('../output/Grok大学-视频课程',import.meta.url))
const narrationRoot = fileURLToPath(new URL('../output/Grok大学-课程朗读',import.meta.url))

// This setting is supplied by the operator. Never derive it from a request.
export function videoOrigin(value,site) {
  if(!value)return ''
  const url=URL.parse(value)
  if(!url || value!==url.origin || url.protocol!=='https:' || url.port || value===site ||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname))
    throw Error('COURSE_VIDEO_ORIGIN 需要独立的 HTTPS 视频域名，不能包含端口、路径、参数或末尾斜线。')
  return url.origin
}

export function videoObject(url,sha256) {
  const match=/^\/media\/(\d\dB?)\/((?:zh|en)(?:-hd|-avc|-lite)?\.mp4)$/.exec(url)
  if(!match || !/^[a-f0-9]{64}$/.test(sha256))throw Error('视频发布路径或摘要不符合清单。')
  return '/media/'+match[1]+'/'+sha256+'/'+match[2]
}

export function audioObject(url,sha256) {
  const match=/^\/media\/audio\/(\d\d)\/((?:zh|en)\.mp3)$/.exec(url)
  if(!match||!/^[a-f0-9]{64}$/.test(sha256))throw Error('朗读音频路径或摘要不符合清单。')
  return '/media/audio/'+match[1]+'/'+sha256+'/'+match[2]
}

// Only one inclusive byte range is needed by native MP4 players (including Safari's 0-1 probe).
function range(header,size) {
  const match=/^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if(!match || !match[1]&&!match[2])return null
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
  const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1
  return start<=end && start<size ? {start,end}:null
}

export function captions(bytes) {
  const srt=bytes.toString('utf8').replace(/^\uFEFF/,'').replaceAll('\r','')
  const cues=srt.trim().split(/\n\n+/).map(block=>{
    const [,time,...lines]=block.split('\n')
    if(!/^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/.test(time) || !lines.length)throw Error('caption')
    const content=lines.join(' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    return time.replaceAll(',','.')+'\n'+content
  })
  return Buffer.from('WEBVTT\n\n'+cues.join('\n\n')+'\n')
}

async function verify(file,asset) {
  const hash=createHash('sha256')
  for await(const part of file.createReadStream({autoClose:false,start:0})) hash.update(part)
  if(hash.digest('hex')!==asset.sha256) throw Error('digest')
}

// Only a receipt produced by the privileged deployment step can pre-approve a
// specific file revision. A missing or obsolete receipt falls back to hashing.
export async function loadReceipts(path) {
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW).catch(()=>null)
  if(!file)return new Set()
  try {
    const st=await file.stat()
    if(!st.isFile() || st.uid!==0 || (st.mode&0o022) || st.size>1024*1024)return new Set()
    const keys=JSON.parse(await file.readFile('utf8'))
    return new Set(Array.isArray(keys)?keys:[])
  }catch{return new Set()}
  finally{await file.close()}
}

// Resolve exact IDs from checked-in evidence. Never interpret URL segments as file names.
export function openMedia({directory=process.env.COURSE_MEDIA||mediaRoot,files=archive,receipts=new Set(),
  audioDirectory=process.env.COURSE_AUDIO||(directory===mediaRoot?narrationRoot:directory+'-Audio'),
  audioFiles=narrationFiles,cdn='',delivery=null,edgeDelivery=null}={}) {
  const root=resolve(directory)
  const origin=videoOrigin(cdn,process.env.PUBLIC_ORIGIN)
  const allowed=new Map()
  const verified=new Map()
  for(const [id,entry] of Object.entries(files)) {
    for(const [variant,asset] of Object.entries(entry.assets)) {
      allowed.set(`/media/${id}/${variant}`,{...asset,root})
    }
  }
  for(const [path,asset] of Object.entries(audioFiles)){
    const url='/media/audio/'+path
    audioObject(url,asset.sha256)
    allowed.set(url,{...asset,root:resolve(audioDirectory),path,audio:true})
  }

  // These optional derivatives are bound to the digest of their exact Chinese source.
  async function derivative(url) {
    const web=root+'-Web'
    const id=/^\/media\/(\d\dB?)\/poster\.jpg$/.exec(url)?.[1]
    if(id && files[id]) {
      const poster=JSON.parse(await readFile(resolve(web,'posters.json'),'utf8'))[id]
      if(poster?.source!==files[id].assets['zh.mp4'].sha256)return
      return {...poster,root:web,path:id+'.jpg'}
    }
    const match=/^\/media\/(\d\d)\/(zh|en)-(avc|lite)\.mp4$/.exec(url)
    if(!match)return
    const [,number,lang,kind]=match
    const lite=kind==='lite'
    if(!files[number] || (!lite && !files[number].av1))return
    const data=JSON.parse(await readFile(resolve(web,lite?'stream.json':number+'.json'),'utf8'))
    const proof=lite?data[number]:data
    if(proof?.source!==files[number].assets['zh.mp4'].sha256 || !proof[lang])return
    return {...proof[lang],root:web,path:`${number}-${lang}${lite?'-lite':''}.mp4`}
  }

  return async function media(req,res) {
    const url=req.url.split('?')[0]
    const finish=status=>{res.writeHead(status);res.end()}
    if(!['GET','HEAD'].includes(req.method)){
      res.setHeader('Allow','GET, HEAD')
      return finish(405)
    }
    let file
    try {
      const asset=allowed.get(url) || await derivative(url)
      if(!asset)return finish(404)
      if(origin && (asset.audio||url.endsWith('.mp4')) && req.url!==url+'?fallback=1') {
        const key=asset.audio?audioObject(url,asset.sha256):videoObject(url,asset.sha256)
        // Older pages only allow OSS in their CSP. Only an opted-in player may use the edge.
        let location
        if(edgeDelivery&&req.url===url+'?cdn=1')location=await edgeDelivery(key,req.method)
        if(!location)location=delivery?await delivery(key,req.method):origin+key
        if(location) {
          res.setHeader('Location',location)
          res.setHeader('Cache-Control','private, no-store')
          res.setHeader('Referrer-Policy','no-referrer')
          return finish(307)
        }
      }
      const base=await realpath(asset.root)
      const path=await realpath(resolve(base,asset.path))
      if(!path.startsWith(base+sep))return finish(404)
      file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
      const stat=await file.stat({bigint:true})
      if(!stat.isFile() || Number(stat.size)!==asset.bytes)return finish(503)
      const fingerprint=[stat.dev,stat.ino,stat.ctimeNs,stat.mtimeNs,asset.sha256].join(':')
      // Hash once per file revision. Concurrent range requests share validation work.
      if(verified.get(url)?.fingerprint!==fingerprint) {
        const checked=stat.uid===0n && !(stat.mode&0o022n) && receipts.has(fingerprint)
        const promise=checked?Promise.resolve():verify(file,asset)
        verified.set(url,{fingerprint,promise})
        promise.catch(()=>{if(verified.get(url)?.promise===promise)verified.delete(url)})
      }
      await verified.get(url).promise
      if(res.destroyed)return
      const vtt=url.endsWith('.vtt')
      const poster=url.endsWith('.jpg')
      const etag='"'+asset.sha256+(vtt?'-vtt1':'')+'"'
      res.setHeader('Content-Type',vtt?'text/vtt; charset=utf-8':poster?'image/jpeg':asset.audio?'audio/mpeg':'video/mp4')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.setHeader('Cross-Origin-Resource-Policy','same-origin')
      res.setHeader('Cache-Control','private, no-cache')
      res.setHeader('ETag',etag)
      if(req.headers['if-none-match']===etag)return finish(304)
      if(vtt) {
        const data=captions(await file.readFile())
        res.setHeader('Content-Length',data.length)
        return res.end(req.method==='HEAD'?undefined:data)
      }
      const {bytes:size}=asset
      res.setHeader('Accept-Ranges','bytes')
      const partial=req.headers.range && (!req.headers['if-range']||req.headers['if-range']===etag)
      const slice=partial?range(req.headers.range,size):{start:0,end:size-1}
      if(!slice) {
        res.setHeader('Content-Range','bytes */'+size)
        return finish(416)
      }
      const {start,end}=slice
      if(partial)res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
      res.writeHead(partial?206:200,{'Content-Length':end-start+1})
      if(req.method==='HEAD')return res.end()
      await pipeline(file.createReadStream({start,end,autoClose:false}),res)
    } catch(err) {
      if(res.destroyed)return
      if(res.headersSent)return res.destroy()
      finish(err.code==='ENOENT'?404:503)
    } finally {
      await file?.close().catch(()=>{})
    }
  }
}
