import {constants,createReadStream,lstatSync,readFileSync,realpathSync,statSync} from 'node:fs'
import {resolve,extname,sep,relative} from 'node:path'
import library from '../content/zh-CN/library.json' with {type:'json'}
import {languageFor} from './locale.mjs'

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.xml':'application/xml; charset=utf-8','.txt':'text/plain; charset=utf-8',
  '.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml','.ico':'image/x-icon'}

const pages=new Set(['/','/catalog','/catalog/ai-fluency','/catalog/grok-bot','/catalog/grok-build',
  '/faq','/glossary','/learning-paths'])
const redirects=new Map([['/index.html','/'],['/home','/']])
for(const course of library){
  const path='/course/'+course.slug
  if(course.kind==='article')redirects.set(path,'/learn/'+course.slug+'/'+course.sections[0].lessons[0].slug)
  else pages.add(path)
  for(const group of course.sections)for(const lesson of group.lessons)pages.add('/learn/'+course.slug+'/'+lesson.slug)
}
const isAccount=/^\/account(?:\/(?:login|register|recover-code|reset))?$/

function missingPage(links,english){
  const prefix=english?'/en':''
  const title=english?'Page not found':'找不到这个页面'
  const site=english?'Grok University':'Grok 大学'
  return Buffer.from(`<!doctype html>
<html lang="${english?'en':'zh-CN'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>404 · ${title} · ${site}</title>
  ${links}
</head>
<body>
  <header class="course-home-header">
    <a class="university-name" href="${prefix}/">${site}</a>
    <nav><a href="${prefix}/catalog">${english?'Catalog':'课程目录'}</a></nav>
  </header>
  <main class="notice">
    <h1>${title}</h1>
    <p>${english?'Check the link or browse the catalog.':'请检查网址，或从课程目录重新查找。'}</p>
    <a class="button primary" href="${prefix}/catalog">${english?'Browse courses':'浏览全部课程'}</a>
    <a class="button" href="${prefix}/">${english?'Home':'返回首页'}</a>
  </main>
</body>
</html>`)
}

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

export function serveStatic(directory,{unixProxy=false}={}){
  const root=resolve(directory),encoded=resolve(root,'../encoded')
  const index=resolve(encoded,'index.json')
  const assets=statSync(index,{throwIfNoEntry:false})?new Map(Object.entries(JSON.parse(readFileSync(index,'utf8')))):null
  const bilingual=assets?assets.has('en/index.html'):!!statSync(resolve(root,'en/index.html'),{throwIfNoEntry:false})?.isFile()
  // Reuse the current build's styles and icons without mounting the app or copying SEO tags.
  const home=resolve(root,'index.html')
  const head=lstatSync(home,{throwIfNoEntry:false})?.isFile()?readFileSync(home,'utf8').split('</head>',1)[0]:''
  const links=(head.match(/<link rel="(?:stylesheet|icon)"[^>]*>/g)||[]).join('\n  ')
  const missing={zh:missingPage(links,false),en:missingPage(links,true)}
  return (req,res)=>{
    const end=code=>{res.writeHead(code);res.end()}
    if(!['GET','HEAD'].includes(req.method))return end(404)
    let parsed,url
    try{
      parsed=new URL(req.url,'http://localhost')
      url=decodeURIComponent(parsed.pathname)
    }
    catch{return end(400)}
    const english=url==='/en'||url.startsWith('/en/')
    const lang=english?'en':'zh'
    const notFound=()=>{
      res.writeHead(404,{'Content-Type':types['.html'],'Content-Language':english?'en':'zh-CN',
        'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store','Content-Length':missing[lang].length})
      res.end(req.method==='HEAD'?undefined:missing[lang])
    }
    const normalized=(english?url.slice(3):url).replace(/\/(?:index\.html)?$/,'')||'/'
    const dest=redirects.get(normalized)??normalized
    const account=isAccount.test(dest)
    const page=pages.has(dest)||account
    if(english&&(!bilingual||!page))return notFound()
    if(account)res.setHeader('X-Robots-Tag','noindex, nofollow')
    let entry='.'+url
    if(page){
      // Resolve legacy language parameters, article aliases and trailing slashes in one hop.
      const query=bilingual?parsed.searchParams.get('lang'):null
      const auto=query==='auto'
      const explicit=auto||query==='zh'||query==='en'
      const target=auto?languageFor(req,unixProxy):explicit?query:lang
      const canonical=(target==='en'?'/en':'')+dest
      if(explicit||canonical!==parsed.pathname){
        if(explicit)parsed.searchParams.delete('lang')
        if(auto)res.setHeader('Cache-Control','private, no-store')
        res.writeHead(auto?302:308,{'Location':canonical+parsed.search})
        return res.end()
      }
      res.setHeader('Content-Language',english?'en':'zh-CN')
      const html=account?'account-shell.html':dest==='/'?'index.html':dest.slice(1)+'/index.html'
      entry=(english?'en/':'')+html
    }else if(/\.(?:txt|xml|html)$/i.test(url)&&!['/robots.txt','/sitemap.xml','/llms.txt'].includes(url)){
      return notFound()
    }
    const file=resolve(root,entry)
    const mime=types[extname(file)]
    if(!file.startsWith(root+sep)||file.includes('\0')||!mime)return notFound()
    const name=relative(root,file)
    const asset=assets?.get(name)
    // A packaged release never serves files added later, even under dist.
    if(assets && !asset)return notFound()
    let path=file,st,encoding=''
    try{
      if(realpathSync(file)!==file)return notFound()
      if(asset?.compressed){
        res.setHeader('Vary','Accept-Encoding')
        encoding=preferred(req.headers['accept-encoding'])
        if(encoding){
          const variant=resolve(encoded,asset.sha+'.'+encoding)
          if(variant.startsWith(encoded+sep)&&statSync(variant,{throwIfNoEntry:false})?.isFile()&&realpathSync(variant)===variant){
            path=variant
          }else encoding=''
        }
      }
      st=statSync(path)
      if(!st.isFile())return notFound()
    }catch{return notFound()}
    res.setHeader('Cache-Control',name.startsWith('assets/')?'public,max-age=31536000,immutable':page&&bilingual?'private, no-cache':'no-cache')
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
