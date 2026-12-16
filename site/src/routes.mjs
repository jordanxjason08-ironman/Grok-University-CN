import {basePath,localPath} from './locale.mjs'
import library from '../../content/zh-CN/library.json' with {type:'json'}
// Public pages have stable paths. Bookmarked hash links from the first edition
// still open the same chapter, account screen or media mode.
const pathPattern=/^\/(?:home|faq|glossary|learning-paths|catalog(?:\/[a-z0-9-]+)?|course\/[a-z0-9-]+|learn\/[a-z0-9-]+\/[a-z0-9-]+|account(?:\/(?:register|login|recover-code|reset))?)?$/
const aliases=new Map(library.filter(c=>c.kind==='article').map(c=>[
  '/course/'+c.slug, '/learn/'+c.slug+'/'+c.sections[0].lessons[0].slug
]))
export function routeFrom({hash,pathname,search}) {
  const legacy=hash.startsWith('#/')?hash.slice(1):''
  const raw=legacy?legacy.split('?')[0]:basePath(pathname)
  const path=raw.replace(/\/$/,'')||'/'
  if(!pathPattern.test(path))return '/not-found'
  const params=new URLSearchParams(legacy?legacy.slice(raw.length):search)
  const view=params.get('view')
  let query=''
  if(path.startsWith('/learn/')&&['video','read','clip'].includes(view))query='?view='+view
  if(path.startsWith('/account/')&&params.has('from')){
    const from=params.get('from')
    if(/^\/(?:home|faq|glossary|learning-paths|catalog|course|learn)(?:\/[a-z0-9-]+){0,2}(?:\?view=(?:video|read|clip))?$/.test(from))
      query='?from='+encodeURIComponent(from)
  }
  return (path==='/home'?'/':aliases.get(path)||path)+query
}

export function navigate(route){
  const url=new URL(route,location.href)
  const path=basePath(url.pathname)
  if(url.origin!==location.origin||!pathPattern.test(path))return
  url.pathname=localPath(path)
  if(location.href===url.href)return
  history.pushState(null,'',url.pathname+url.search)
  window.dispatchEvent(new Event('course-navigate'))
}

export function installRoutes(onRoute){
  let last
  const sync=()=>{
    const route=routeFrom(location)
    if(location.hash.startsWith('#/')&&route!=='/not-found'){
      const target=new URL(localPath(route),location.origin)
      history.replaceState(null,'',target.pathname+target.search)
    }
    if(last===route)return
    if(last!==undefined){
      onRoute(route)
      window.dispatchEvent(new Event('course-page'))
    }
    last=route
  }
  const follow=e=>{
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)return
    const link=e.target.closest?.('a[href]')
    if(!link||link.target&&link.target!=='_self'||link.hasAttribute('download'))return
    const url=new URL(link.href)
    const path=basePath(url.pathname)
    if(url.origin!==location.origin||url.hash||url.searchParams.has('lang')||!pathPattern.test(path)||url.pathname!==localPath(path))return
    e.preventDefault()
    if(routeFrom(url)===routeFrom(location)){window.scrollTo(0,0);return}
    navigate(link.href)
  }
  const events=['popstate','hashchange','course-navigate']
  sync()
  for(const name of events)window.addEventListener(name,sync)
  document.addEventListener('click',follow)
  return ()=>{
    for(const name of events)window.removeEventListener(name,sync)
    document.removeEventListener('click',follow)
  }
}

// A page reached via pushState should have the same metadata as a direct GET.
// Only copy the site's own descriptive tags. Never insert executable HTML.
export function syncMetadata(route){
  const path=localPath(route.split('?')[0])
  const privatePage=route.startsWith('/account')||route==='/not-found'
  const head=document.head
  const canonical=head.querySelector('link[rel=canonical]')
  if(!privatePage&&canonical&&new URL(canonical.href).pathname===path)return
  for(const child of head.querySelectorAll('[data-seo],meta[data-private]')){
    if(child.tagName!=='TITLE')child.remove()
  }
  if(privatePage){
    const robots=document.createElement('meta')
    robots.name='robots'
    robots.content='noindex,nofollow'
    robots.dataset.private='1'
    head.append(robots)
    return
  }
  const abort=new AbortController()
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(6000)])
  fetch(path,{signal,credentials:'omit',referrerPolicy:'no-referrer'}).then(async response=>{
    if(!response.ok||!response.headers.get('content-type')?.startsWith('text/html'))return
    const text=await response.text()
    if(signal.aborted||localPath(routeFrom(location).split('?')[0])!==path)return
    const src=new DOMParser().parseFromString(text.split(/<\/head>/i)[0]+'</head>','text/html').head
    const url=src.querySelector('link[rel=canonical][data-seo]')
    if(!url||new URL(url.href).pathname!==path)return
    for(const el of src.querySelectorAll('[data-seo]')){
      if(el.tagName==='TITLE'){document.title=el.textContent;continue}
      if(!el.matches('meta[name=description],meta[property^="og:"],meta[name^="twitter:"],link[rel=canonical],link[rel=alternate][hreflang],script[type="application/ld+json"]'))continue
      const tag=document.createElement(el.localName)
      for(const key of ['name','property','content','rel','href','hreflang','type'])if(el.hasAttribute(key))tag.setAttribute(key,el.getAttribute(key))
      if(el.tagName==='SCRIPT')tag.textContent=el.textContent
      tag.dataset.seo=''
      head.append(tag)
    }
  }).catch(()=>{}) // A transient metadata failure must not interrupt reading.
  return ()=>abort.abort()
}
