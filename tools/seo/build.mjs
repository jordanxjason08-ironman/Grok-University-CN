// Post-process a Vite build before compression. A failed run must not be published.
import {existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {publicPages, origin, siteName, englishName} from './pages.mjs'

const escape = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const editions = [
  {lang:'zh-CN',suffix:'',name:siteName,prefix:'',locale:'zh_CN'},
  {lang:'en',suffix:'?lang=en',name:englishName,prefix:'en/',locale:'en_US'}
]

function linkedData({name,path,description,entity,crumbs},edition) {
  const url = origin + path + edition.suffix
  const root = origin+'/'+edition.suffix
  const website = {'@type':'WebSite','@id':root+'#website',url:root,name:edition.name,inLanguage:edition.lang}
  const graph = []
  const page = {'@type':entity?.['@type'] === 'ItemList' ? 'CollectionPage' : 'WebPage',
    '@id':url+'#page', url, name, description, inLanguage:edition.lang, isPartOf:{'@id':website['@id']}}
  if (path === '/') graph.push(website)
  if (crumbs.length) {
    page.breadcrumb = {'@id':url+'#breadcrumb'}
    graph.push({...page.breadcrumb, '@type':'BreadcrumbList', itemListElement:crumbs.map(([label,href],i) =>
      ({'@type':'ListItem',position:i+1,name:label,item:origin+href+edition.suffix}))})
  }
  if (entity) {
    page.mainEntity = {'@id':url+'#content'}
    graph.push({...page.mainEntity, ...entity, url, mainEntityOfPage:{'@id':page['@id']}})
  }
  // Keep arbitrary text inside the inert JSON script element, including literal </script>.
  return JSON.stringify({'@context':'https://schema.org','@graph':[page,...graph]}).replaceAll('<','\\u003c')
}

function head(data,edition) {
  const {path,title,description,cover,entity} = data
  const url = origin+path+edition.suffix
  const picture = origin+cover.cover
  const alt = edition.lang==='en'?cover.title+' course cover':'《'+cover.title+'》课程封面'
  const og = {'og:site_name':edition.name,'og:locale':edition.locale,'og:type':entity?.['@type']==='Article'?'article':'website',
    'og:url':url,'og:title':title,'og:description':description,'og:image':picture,'og:image:alt':alt}
  const names = {description, 'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,
    'twitter:image':picture,'twitter:image:alt':alt}
  return [
    '<title data-seo>'+escape(title)+'</title>',
    '<link rel="canonical" href="'+escape(url)+'" data-seo>',
    ...[['zh-CN','?lang=zh'],['en','?lang=en'],['x-default','']].map(([lang,query])=>
      '<link rel="alternate" hreflang="'+lang+'" href="'+escape(origin+path+query)+'" data-seo>'),
    ...Object.entries(names).map(([name,content])=>'<meta name="'+name+'" content="'+escape(content)+'" data-seo>'),
    ...Object.entries(og).map(([name,content])=>'<meta property="'+name+'" content="'+escape(content)+'" data-seo>'),
    '<script type="application/ld+json" data-seo>'+linkedData(data,edition)+'</script>'
  ].join('\n    ')
}

function shell(html) {
  // Preserve the real Vite entry points, favicon and styles, including their attributes.
  if (/<meta\b[^>]*(?:\bdata-private\b|\bnoindex\b)/i.test(html))
    throw new Error('Refusing to pre-render a private build')
  if (!/<script\b[^>]*\bsrc="\/assets\/[^"]+\.js"/.test(html) || !/<html\b[^>]*lang="zh-CN"/.test(html))
    throw new Error('Expected the compiled Chinese Vite entry page')
  const stripped = html.replace(/<!--seo:head-->[\s\S]*?<!--\/seo:head-->/, '')
    .replace(/<!--seo:body-->[\s\S]*?<!--\/seo:body-->/, '<div id="root"></div>')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'')
    .replace(/<meta\b[^>]*\bname="description"[^>]*>/gi,'')
    .replace(/\s*<\/head>/,'\n  </head>')
  if (!stripped.includes('<div id="root"></div>') || !stripped.includes('</head>') ||
      /(?:rel="canonical"|<script\b[^>]*application\/ld\+json)/i.test(stripped))
    throw new Error('Unrecognised Vite root or conflicting SEO markup')
  return (page,edition) => stripped.replace('<html lang="zh-CN"', '<html lang="'+edition.lang+'"').replace('</head>', ()=>'  <!--seo:head-->\n    '+head(page,edition)+'\n    <!--/seo:head-->\n  </head>')
    .replace('<div id="root"></div>', ()=>'<!--seo:body-->'+page.html+'<!--/seo:body-->')
}

export function buildSEO(directory) {
  const dir = realpathSync(resolve(directory))
  const checkedFile = relative => {
    let file = dir
    for (const segment of relative.split('/')) {
      if (!/^[a-z0-9-]+(?:\.(?:xml|txt|html))?$/.test(segment)) throw new Error('Invalid SEO output path')
      file = join(file,segment)
      if (lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink()) throw new Error('Unexpected symlink in build')
    }
    return file
  }
  const index = checkedFile('index.html')
  const pageHTML = shell(readFileSync(index,'utf8'))
  const files = new Map()
  const paths = new Set()
  for (const edition of editions) {
    const names = new Set(), seen = new Set()
    for (const page of publicPages(edition.lang==='en')) {
      if (!page.description || !page.title || names.has(page.title) || seen.has(page.path) ||
          !/^\/(?:catalog(?:\/[a-z0-9-]+)?|course\/[a-z0-9-]+|learn\/[a-z0-9-]+\/[a-z0-9-]+)?$/.test(page.path))
        throw new Error('Duplicate or invalid public page: '+page.path)
      names.add(page.title)
      seen.add(page.path)
      const filename = checkedFile(edition.prefix+(page.path === '/' ? 'index.html' : page.path.slice(1)+'/index.html'))
      const html = pageHTML(page,edition)
      for (const [,src] of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
        if (!/^\/course-images\/[a-f0-9]+\.(?:png|jpg)$/.test(src) || !existsSync(join(dir,src)))
          throw new Error('Local image missing from build: '+src)
      }
      files.set(filename, html)
    }
    if (!paths.size)for(const path of seen)paths.add(path)
    if (seen.size!==paths.size||[...seen].some(path=>!paths.has(path)))throw Error('Language coverage mismatch')
  }
  const urls = [...paths].map(path=>'  <url><loc>'+escape(origin+path)+'</loc></url>')
  files.set(checkedFile('sitemap.xml'), ['<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',...urls,'</urlset>',''].join('\n'))
  files.set(checkedFile('robots.txt'), ['User-agent: *','Allow: /','Disallow: /api/','Disallow: /media/',
    'Disallow: /account','','Sitemap: '+origin+'/sitemap.xml',''].join('\n'))
  for (const [filename,html] of files) {
    mkdirSync(join(filename,'..'),{recursive:true})
    writeFileSync(filename,html)
  }
  return paths.size
}

if (import.meta.main) console.log('Pre-rendered public pages:',buildSEO(process.argv[2] || 'dist'))
