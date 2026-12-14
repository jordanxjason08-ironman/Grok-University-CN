import {constants,createReadStream,readFileSync,realpathSync,statSync} from 'node:fs'
import {resolve,extname,sep,relative} from 'node:path'
import library from '../content/zh-CN/library.json' with {type:'json'}
import {languageFor} from './locale.mjs'

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.xml':'application/xml; charset=utf-8','.txt':'text/plain; charset=utf-8',
  '.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml','.ico':'image/x-icon'}

const pages=new Set(['/catalog','/catalog/ai-fluency','/catalog/grok-bot','/catalog/grok-build'])
const redirects=new Map([['/index.html','/'],['/home','/']])
for(const course of library){
  const path='/course/'+course.slug
  if(course.kind==='article')redirects.set(path,'/learn/'+course.slug+'/'+course.sections[0].lessons[0].slug)
  else pages.add(path)
  for(const group of course.sections)for(const lesson of group.lessons)pages.add('/learn/'+course.slug+'/'+lesson.slug)
}
const isAccount=/^\/account(?:\/(?:login|register|recover-code|reset))?$/

function preferred(header=''){
  let encoding='',weight=0
  for(const token of header.split(',')){
    const match=/^(br|gzip|identity)(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(token.trim())
    if(!match)continue
    const q=Number(match[2]??1),kind=match[1].toLowerCase()
    if(q>weight || (q>0 && q===weight && kind==='br')){weight=q;encoding=kind}
  }
  return encoding==='identity'?'':encoding
}

export function serveStatic(directory,{previewPaths,unixProxy=false}={}){
  const root=resolve(directory),encoded=resolve(root,'../encoded')
  const index=resolve(encoded,'index.json')
  const assets=statSync(index,{throwIfNoEntry:false})?new Map(Object.entries(JSON.parse(readFileSync(index,'utf8')))):null
  const bilingual=assets?assets.has('en/index.html'):!!statSync(resolve(root,'en/index.html'),{throwIfNoEntry:false})?.isFile()
  return (req,res)=>{
    const end=code=>{res.writeHead(code);res.end()}
    if(!['GET','HEAD'].includes(req.method))return end(404)
    let url,search
    try{
      const parsed=new URL(req.url,'http://localhost')
      url=decodeURIComponent(parsed.pathname)
      search=parsed.search
    }
    catch{return end(400)}
    const normalized=url.replace(/\/(?:index\.html)?$/,'')||'/'
    const dest=redirects.get(normalized)??normalized
    const account=isAccount.test(dest)
    const localOnly=previewPaths?.has(dest)===true
    const page=pages.has(dest)||dest==='/'||account||localOnly
    if(page&&dest!==url){
      res.writeHead(308,{'Location':dest+search})
      return res.end()
    }
    if(!page&&(/\.(?:txt|xml|html)$/i.test(url)&&!['/robots.txt','/sitemap.xml'].includes(url)))return end(404)
    if(account||localOnly||previewPaths)res.setHeader('X-Robots-Tag','noindex, nofollow')
    const html=account?'account-shell.html':dest==='/'?'index.html':dest.slice(1)+'/index.html'
    const negotiate=page&&bilingual&&!localOnly
    const lang=negotiate?languageFor(req,new URLSearchParams(search).get('lang'),unixProxy):'zh'
    const variant=(lang==='en'?'en/':'')+html
    const entry=page?((localOnly||!assets&&!statSync(resolve(root,variant),{throwIfNoEntry:false}))?
      (lang==='en'?'en/index.html':'index.html'):variant):'.'+url
    if(negotiate){
      res.setHeader('Content-Language',lang==='en'?'en':'zh-CN')
      res.setHeader('Vary','Cookie, Accept-Language')
    }
    const file=resolve(root,entry)
    const mime=types[extname(file)]
    if(!file.startsWith(root+sep)||file.includes('\0')||!mime)return end(404)
    const name=relative(root,file)
    const asset=assets?.get(name)
    // A packaged release never serves files added later, even under dist.
    if(assets && !asset)return end(404)
    let path=file,st,encoding=''
    try{
      if(realpathSync(file)!==file)return end(404)
      if(asset?.compressed){
        res.setHeader('Vary',negotiate?'Cookie, Accept-Language, Accept-Encoding':'Accept-Encoding')
        encoding=preferred(req.headers['accept-encoding'])
        if(encoding){
          const variant=resolve(encoded,asset.sha+'.'+encoding)
          if(variant.startsWith(encoded+sep)&&statSync(variant,{throwIfNoEntry:false})?.isFile()&&realpathSync(variant)===variant){
            path=variant
          }else encoding=''
        }
      }
      st=statSync(path)
      if(!st.isFile())return end(404)
    }catch{return end(404)}
    res.setHeader('Cache-Control',name.startsWith('assets/')?'public,max-age=31536000,immutable':negotiate?'private, no-cache':'no-cache')
    if(asset){
      const etag='"'+asset.sha+(encoding?'-'+encoding:'')+'"'
      res.setHeader('ETag',etag)
      const tags=(req.headers['if-none-match']||'').split(',').map(t=>t.trim().replace(/^W\//,''))
      if(tags.includes(etag)||tags.includes('*'))return end(304)
    }
    if(encoding)res.setHeader('Content-Encoding',encoding)
    res.writeHead(200,{'Content-Type':mime,'Content-Length':st.size})
    if(req.method==='HEAD')return res.end()
    createReadStream(path,{flags:constants.O_RDONLY|constants.O_NOFOLLOW}).on('error',()=>res.destroy()).pipe(res)
  }
}
