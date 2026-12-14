import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import library from '../content/zh-CN/library.json' with {type:'json'}
import home from '../content/zh-CN/home.json' with {type:'json'}
import quizzes from '../content/zh-CN/quizzes.json' with {type:'json'}
import {buildSEO} from '../tools/seo/build.mjs'

const base = 'https://grok.51winwin.com'
const template = '<!doctype html><html lang="zh-CN"><head><title>替换标题</title><meta name="description" content="替换摘要"><link rel="stylesheet" href="/assets/index-x.css"><script type="module" src="/assets/index-x.js"></script></head><body><div id="root"></div></body></html>'
const paths = ['/', '/catalog', ...home.sections.map(s=>'/catalog/'+s.route)]
const lessons = new Map()
for (const c of library) {
  if (c.kind !== 'article') paths.push('/course/'+c.slug)
  for (const l of c.sections.flatMap(g=>g.lessons)) {
    const path = '/learn/'+c.slug+'/'+l.slug
    lessons.set(path, {c,l})
    paths.push(path)
  }
}

function workspace(t) {
  const folder = mkdtempSync(join(tmpdir(),'grok-html-'))
  t.after(()=>rmSync(folder,{recursive:true, force:true}))
  mkdirSync(join(folder,'course-images'))
  for (const file of readdirSync(new URL('../assets/course-images/',import.meta.url))) {
    writeFileSync(join(folder,'course-images',file),'')
  }
  writeFileSync(join(folder,'index.html'),template)
  return folder
}

test('所有正式资源和章节均可沿普通链接抵达，页面、站点地图、摘要和结构化数据一致', t => {
  const folder = workspace(t)
  const read = name => readFileSync(join(folder,name),'utf8')
  assert.equal(buildSEO(folder),paths.length)
  const map = read('sitemap.xml')
  const urls = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1])
  assert.deepEqual(new Set(urls),new Set(paths.map(path=>base+path)))
  assert.equal(urls.length, paths.length)
  assert.doesNotMatch(urls.join(' '),/[?#]|\/account|\/api\/|\/media\/|\.html/)
  const robots = read('robots.txt')
  assert.match(robots,/^User-agent: \*\nAllow: \/\n/)
  for (const path of ['/api/', '/media/', '/account']) assert.ok(robots.includes('Disallow: '+path+'\n'))
  assert.ok(robots.includes('Sitemap: '+base+'/sitemap.xml'))

  const visited = new Set(['/'])
  const titles = new Set(), descriptions = new Set()
  // Start at / and follow only actual in-content anchors. No script execution or sitemap discovery.
  for (const path of visited) {
    const html = read(path+'/index.html')
    const [head,body] = html.split('</head>')
    const url = base + path
    assert.match(head,/<script type="module" src="\/assets\/index-x.js"><\/script>/)
    assert.match(head,/<link rel="stylesheet" href="\/assets\/index-x.css">/)
    assert.equal((head.match(/<title\b/g)||[]).length,1)
    assert.equal((head.match(/<meta name="description"/g)||[]).length,1)
    assert.equal((head.match(/<link rel="canonical"/g)||[]).length,1)
    assert.ok(head.includes('<link rel="canonical" href="'+url+'" data-seo>'),path)
    assert.ok(head.includes('property="og:url" content="'+url+'"'),path)
    assert.match(head,/property="og:image" content="https:\/\/grok\.51winwin\.com\/course-images\/[a-f\d]+\.(?:png|jpg)"/)
    const title = head.match(/<title data-seo>([^<]+)<\/title>/)[1]
    const description = head.match(/<meta name="description" content="([^"]+)" data-seo>/)[1]
    assert.ok(description.length>=20 && description.length<=150,path)
    titles.add(title)
    descriptions.add(description)
    const data = JSON.parse(head.match(/<script type="application\/ld\+json" data-seo>([^<]+)<\/script>/)[1])
    const [page,...entities] = data['@graph']
    assert.equal(data['@context'],'https://schema.org')
    assert.equal(page.url,url)
    assert.equal(page.inLanguage,'zh-CN')
    if (path !== '/') {
      const trail = entities.find(x=>x['@type']==='BreadcrumbList').itemListElement
      assert.equal(trail.at(-1).item,url)
      assert.ok(trail.every((x,i)=>x.position===i+1 && urls.includes(x.item)))
    }
    assert.doesNotMatch(html,/替换标题|替换摘要|<iframe|<style|\sstyle=|\son\w+=|#\/|\.sqlite|\.private\/|(?:href|src)="\/(?:api|media|ops)\/|auth_key=|对话试用|noindex/i)
    assert.doesNotMatch(body,/<script\b/i)
    assert.equal((body.match(/<main\b/g)||[]).length,1)
    assert.equal((body.match(/<h1\b/g)||[]).length,1)
    assert.match(body,/独立中文学习站/)
    assert.match(body,/href="https:\/\/learn\.grok\.com\//)
    for (const [anchor,href] of body.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/g)) {
      if (href.startsWith('https://')) continue
      if (href.startsWith('#')) { assert.ok(body.includes('id="'+href.slice(1)+'"'),path); continue }
      if (href === '/account/login') {assert.match(anchor,/rel="nofollow"/); continue}
      assert.ok(paths.includes(href),path+' → '+href)
      visited.add(href)
    }
    if (lessons.has(path)) {
      const {c,l} = lessons.get(path)
      const content = entities.find(x=>x['@id']===url+'#content')
      assert.equal(content['@type'],l.kind==='article'?'Article':'LearningResource')
      if (l.video && l.kind !== 'replay') assert.match(body,/阅读图文/)
      if (l.kind === 'replay') assert.match(body,/中文录像 · \d+:\d+/)
      if (l.kind === 'guide') assert.match(body,/本站根据公开课程介绍编写/)
      if (l.kind === 'quiz') {
        for (const [question,,,explanation] of quizzes[c.slug]) {
          assert.ok(body.includes(question),path)
          assert.ok(!body.includes(explanation),path)
        }
      }
    }
  }
  assert.equal(visited.size,paths.length)
  assert.equal(titles.size,paths.length)
  assert.equal(descriptions.size,paths.length)
  const englishTitles=new Set()
  for(const path of visited){
    const en=read('en'+path+'/index.html')
    const canonical=base+path+'?lang=en'
    assert.match(en,/<html lang="en">/)
    assert.doesNotMatch(en,/[一-龥]|auth_key=|\.sqlite|x-oss-signature|<iframe/i,path)
    assert.ok(en.includes('<link rel="canonical" href="'+canonical+'" data-seo>'),path)
    for(const doc of [en,read(path+'/index.html')]){
      assert.ok(doc.includes('hreflang="en" href="'+canonical+'"'))
      assert.ok(doc.includes('hreflang="zh-CN" href="'+base+path+'?lang=zh"'))
    }
    const data=JSON.parse(en.match(/<script type="application\/ld\+json" data-seo>([^<]+)<\/script>/)[1])
    const page=data['@graph'][0]
    assert.equal(page.inLanguage,'en')
    assert.equal(page.url,canonical)
    assert.ok(page.description.length>18)
    englishTitles.add(en.match(/<title data-seo>([^<]+)<\/title>/)[1])
  }
  assert.equal(englishTitles.size,paths.length)
  const first = read('index.html')
  assert.equal(buildSEO(folder),paths.length)
  assert.equal(read('index.html'),first)
})

test('预渲染拒绝试用站、账号页面、源码模板、重复规范网址和缺图的构建', t=>{
  const dir = workspace(t), entry = join(dir,'index.html')
  for (const tag of ['<meta name="robots" content="noindex,nofollow">','<meta data-private>']) {
    writeFileSync(entry,template.replace('</head>',tag+'</head>'))
    assert.throws(()=>buildSEO(dir),/private build/)
    assert.deepEqual(readdirSync(dir).sort(),['course-images','index.html'])
  }
  writeFileSync(entry,template.replace('/assets/index-x.js','/src/main.jsx'))
  assert.throws(()=>buildSEO(dir),/compiled Chinese Vite entry/)
  writeFileSync(entry,template.replace('</head>','<link rel="canonical" href="/"></head>'))
  assert.throws(()=>buildSEO(dir),/conflicting SEO/)
  writeFileSync(entry,template)
  rmSync(join(dir,library[0].cover))
  assert.throws(()=>buildSEO(dir),/image missing/)
  assert.equal(readFileSync(entry,'utf8'),template)
})
