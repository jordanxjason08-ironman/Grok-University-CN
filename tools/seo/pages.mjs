// No remote requests or client-side code during rendering. Only public, reviewed course data.
import {readFileSync} from 'node:fs'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {durationLabel, recordings, narration} from '../../site/src/video.mjs'
import {localPath} from '../../site/src/locale.mjs'
import {StudyLinks,StudyArticle,Takeaway,Byline,studyPages,editor,modified} from '../../site/src/study.mjs'
import {describeLesson} from './descriptions.mjs'

export const origin = 'https://grok.51winwin.com'
export const siteName = 'Grok 大学 · 独立中文学习站'
export const englishName = 'Grok University · Independent learning site'

function englishDescription(c,l,body,duration) {
  if(l.kind==='article')return c.description
  if(l.kind==='quiz')return 'Test your understanding of '+c.title+' with five practice questions and explanations from this independent learning site.'
  if(l.kind==='guide')return 'Review '+c.title+' with this independent study guide and a practical exercise based on the public course description.'
  if(l.kind==='replay')return c.title+' · '+duration+'. '+c.description
  const text=body.replace(/\s+/g,' ').trim()
  const summary=text.length>155?text.slice(0,153).replace(/\s+\S*$/,'')+'…':text
  return text.length<35?l.title+' in '+c.title+'. '+c.description:summary
}

export function* publicPages(english=false) {
  const tr=(zh,en)=>english?en:zh
  const siteTitle=tr(siteName,englishName)
  const locale=tr('zh-CN','en')
  const lang=tr('zh','en')
  const local=href=>href.startsWith('/')?localPath(href,lang):href
  const load=key=>JSON.parse(readFileSync(new URL('../../content/'+locale+'/'+key+'.json',import.meta.url)))
  const home=load('home'),library=load('library'),guides=load('guides'),quizzes=load('quizzes')
  const summaries=english?null:load('takeaways')
  const types = {eLearning:tr('图文课程','eLearning'), 'Recorded webinar':tr('录像课','Recorded webinar'), Article:tr('文章','Article')}
  const sections = home.sections
  const topics = new Map(sections.map(t => [t.area, t]))
  const courses = new Map(library.map(c => [c.slug, c]))
  const topicsIntro = english ? {
    'ai-fluency': 'Learn how models produce answers, check for hallucinations and estimate token costs. Explore the AI adoption maturity model and durable skills framework.',
    'grok-bot': 'Build a team of bots for research, marketing or support. Learn how to give a bot clear instructions and create reusable skills and routines.',
    'grok-build': 'Explore your codebase, review changes, connect tools through MCP and coordinate multiple agents with Grok Build.'
  } : {
    'ai-fluency': '从模型怎样生成回答开始，学习识别幻觉、理解 Token 成本，并对照 AI 应用成熟度模型和持久能力框架评估团队进展。',
    'grok-bot': '学习创建和管理 Grok Bot，把常用工作整理成技能或例行任务，查看营销、客户支持和团队协作中的应用。',
    'grok-build': '学习用 Grok Build 理解代码库、实现功能和审查改动，了解如何分配多智能体任务、选择模型和连接 MCP 工具。'
  }

  function slug(value) {
    if (typeof value !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
      throw new Error('Unexpected course route')
    return value
  }
  const areaPath = topic => '/catalog/' + slug(topic.route)
  const lessonPath = (c, l) => '/learn/' + slug(c.slug) + '/' + slug(l.slug)
  const coursePath = c => c.kind === 'article' ? lessonPath(c, c.sections[0].lessons[0]) : '/course/' + slug(c.slug)
  const recording = lesson => {
    const list = recordings(lesson).filter(v => v.slot === 'main')
    return list.find(v => v.origin === 'extended') || list[0]
  }

  function checkedImage(src) {
    if (!/^\/course-images\/[a-f0-9]+\.(?:png|jpg)$/.test(src)) throw new Error('Unexpected course image')
    return src
  }

  function sourceURL(src) {
    if (!/^https:\/\/learn\.grok\.com\/[a-z0-9/-]+$/.test(src)) throw new Error('Unexpected course source')
    return src
  }

  function bodyLink(href) {
    if (href.startsWith('#/course/')) return coursePath(courses.get(href.slice('#/course/'.length)))
    const url = new URL(href)
    if (url.protocol !== 'https:' || url.username || url.password || url.search)
      throw new Error('Unexpected lesson link')
    return href
  }

  // All text and attributes are escaped by the React server renderer. Never forward arbitrary props.
  const h = (tag, attrs, ...children) => createElement(tag, attrs, ...children.flat(Infinity))
  const box = (className, ...children) => h('div', {className}, children)
  const p = text => h('p', null, text)
  const link = (href, title, className, attrs) => h('a', {href:local(href), className, ...attrs}, title)
  const image = (src, alt, props) => h('img', {src: checkedImage(src), alt, loading:'lazy', ...props})
  const words = nodes => nodes.map(n => typeof n === 'string' ? n : n[0] === 'br' ? '\n' : words(n[2])).join('')
  const tags = new Set(('div h2 h3 h4 p strong section ol li ul figure figcaption table thead tbody tr td th a '
    + 'blockquote em span footer svg title desc rect circle text code').split(' '))
  const svgAttrs = 'viewBox x y cx cy r rx fill width height stroke strokeWidth fontSize fontWeight textAnchor'.split(' ')

  function blocks(nodes, outline) {
    return nodes.map(node => {
      if (typeof node === 'string') return node
      const [tag, props, children] = node
      switch (tag) {
        case 'img': return h('span', {className:'illustration'},
          h('span', {className:'translation-plane'},
            image(props.src, props.alt, {width:props.width, height:props.height})))
        case 'br': return h('br')
        case 'clip': return h('noscript', null, h('span', {className:'reading-note'}, tr('启用 JavaScript 后可查看操作演示。','Enable JavaScript to watch the demo.')))
        case 'gb-prompt-demo': return h('section', {className:'prompt-demo', 'aria-label':props.title},
          h('header', null, h('strong', null, props.title), h('small', null, tr('Grok Build 演示','Grok Build demo'))),
          blocks(children, outline))
        case 'gb-user': return box('user-message', blocks(children, outline))
        case 'gb-agent': return h('details', {className:'agent-reply'},
          h('summary', null, tr('查看智能体示例回复','Read the sample response')), blocks(children, outline))
        case 'gb-file': return box('file-change', h('code', null, props.name))
        case 'gb-file-ref': return h('code', {className:'file-ref'}, words(children))
        case 'pre': return box('code-example', h('pre', null, h('code', null, words(children))),
          props.translation && h('details', null, h('summary', null, tr('查看中文说明','Chinese explanation')), h('pre', null, props.translation)))
      }
      if (!tags.has(tag)) throw new Error('Unknown lesson block: ' + tag)
      const attrs = {className:props.className}
      if (tag === 'a') attrs.href = local(bodyLink(props.href))
      if (tag === 'ol') attrs.start = props.start
      if (tag === 'td' || tag === 'th') Object.assign(attrs, {colSpan:props.colSpan, rowSpan:props.rowSpan})
      if (['svg','text','rect','circle'].includes(tag)) {
        if (tag === 'svg') attrs.role = 'img'
        for (const key of svgAttrs) if (props[key] != null) attrs[key] = props[key]
      }
      if (tag === 'h2' || tag === 'h3') {
        attrs.id = 'section-' + outline.length
        outline.push({id:attrs.id, label:words(children)})
      }
      const body = ['text','title','desc','code'].includes(tag) ? words(children) : blocks(children, outline)
      const element = h(tag, attrs, body)
      return tag === 'table'
        ? h('div', {className:'table-scroll', tabIndex:0, role:'region', 'aria-label':tr('表格，可横向滚动','Table, scroll horizontally')}, element)
        : element
    })
  }

  function frame(main, course, source = 'https://learn.grok.com/catalog') {
    const login = link('/account/login', tr('登录','Sign in'), 'home-sign-in', {rel:'nofollow'})
    const header = course ? h('header', {className:'site-header reader-header'},
      link('/catalog', tr('课程目录','Catalog'), 'brand'),
      course.kind === 'article' ? link('/', tr('Grok 大学','Grok University'), 'header-course') : link(coursePath(course), course.title, 'header-course'),
      login)
      : h('header', {className:'course-home-header'}, link('/', tr('Grok 大学','Grok University'), 'university-name'),
        h('nav', {'aria-label':tr('课程导航','Course navigation')}, link('/catalog', tr('浏览全部课程','Browse all resources'))), login)
    const footer = h('footer', {className:'site-footer'}, h('span', null, siteTitle), h(StudyLinks,{lang}),
      link(sourceURL(source), tr('查看原站课程','View original course'), 'under', {rel:'noreferrer'}))
    return renderToStaticMarkup(h('div', {id:'root'}, link('#main-content', tr('跳到主要内容','Skip to main content'), 'skip-link'), header, main, footer))
  }

  function card(c, featured = false) {
    return link(coursePath(c), [
      box('course-cover', image(c.cover, ''), h('span', {className:'cover-title','aria-hidden':'true'}, c.title),
        h('span', {className:'type-badge'}, types[c.type])),
      box('card-copy', h(featured ? 'h3' : 'h2', null, c.title), p(c.description),
        !featured && box('card-meta', h('span', {className:'area-tag'}, topics.get(c.area).title),
          c.kind !== 'article' && h('span', {className:'lesson-number'}, c.lessonCount + tr(' 节',' lessons'))))
    ], 'course-card' + (featured ? ' featured-card' : ''))
  }

  function homePage() {
    return frame(h('main', {id:'main-content',className:'home-page'},
      h('section', {className:'home-hero'}, h('h1', null, home.title), p(home.description), h(StudyLinks,{lang})),
      sections.map(t => h('section', {className:'home-group','aria-labelledby':'home-' + t.route},
        box('home-group-heading', h('h2', {id:'home-' + t.route}, t.title),
          link(areaPath(t), tr('查看全部','View all'), 'view-all-link', {'aria-label':tr('查看' + t.title + '全部资源','View all '+t.title+' resources')})),
        box('home-grid', t.resources.map(name => card(courses.get(name), true)))))))
  }

  function catalogPage(topic, list, name, description) {
    const category = (path, title, active) => link(path, title, active ? 'button primary' : 'button',
      active ? {'aria-current':'page'} : undefined)
    return frame(h('main', {id:'main-content',className:'catalog-page'},
      box('catalog-heading', h('h1', null, name), p(description)),
      h('nav', {className:'area-filters', 'aria-label':tr('课程主题','Topics')},
        category('/catalog', tr('全部','All'), !topic), sections.map(t => category(areaPath(t), t.title, topic === t))),
      h('p', {className:'result-count'}, tr('共 ','') + list.length + tr(' 项学习资源',' resources')),
      box('course-grid', list.map(c => card(c)))))
  }

  function detailPage(c, lessons) {
    const topic = topics.get(c.area)
    return frame(h('main', {id:'main-content',className:'detail-page'},
      link(areaPath(topic), tr('返回','Back to ') + topic.title + tr('课程目录',' catalog'), 'back-link'),
      box('detail-heading', h('h1', null, c.title), p(c.description),
        box('detail-tags', [types[c.type], c.lessonCount + tr(' 节',' lessons'), topic.title].map(v => h('span', null, v)))),
      box('detail-layout',
        box('detail-main', c.detailImage && image(c.detailImage, '', {className:'detail-art'}),
          c.overview && h('p', {className:'overview-copy'}, c.overview),
          h('section', {className:'outcomes'}, h('h2', null, tr('你将学到什么','What you’ll learn')),
            h('ul', null, c.outcomes.map(s => h('li', null, s)))),
          h('section', {className:'syllabus'}, h('h2', null, tr('课程内容','Course contents')),
            c.sections.map(group => box('syllabus-section', h('h3', null, group.title),
              h('ol', null, group.lessons.map(l => {
                const main = recording(l)
                return h('li', null, link(lessonPath(c, l), [h('span', null, l.title),
                  main && h('small', null, durationLabel(main))]))
              })))))),
        h('aside', {className:'course-aside'},
          link(lessonPath(c, lessons[0]), c.type === 'Recorded webinar' ? tr('观看录像','Watch recording') : tr('开始学习','Get started'), 'button primary'),
          h('section', null, h('h2', null, tr('适合谁学习','Who it’s for')), p(c.audience)),
          c.badge && h('section', null, h('h2', null, tr('课程自测','Practice quiz')), p(tr('本站提供中文自测，不发放原站徽章或证书。','We offer an independent practice quiz. We do not issue official badges or certificates.'))),
          link(sourceURL(c.source), tr('查看原站课程','View original course'), 'source-link')))), null, c.source)
  }

  function reading(c, l, nodes, outline, duration) {
    if (l.kind === 'guide') return [
      p(tr('这份中文导读和练习由本站根据公开课程介绍编写。原版讲座笔记需要学员权限。','We wrote this guide and exercise using the public course description. Original webinar notes require learner access.')),
      guides[c.slug].map(([heading, text]) => h('section', null, h('h2', null, heading), p(text)))
    ]
    if (l.kind === 'quiz') return [
      p(tr('以下单选题由本站根据公开课程编写，成绩不计入原站认证。','We wrote these single-choice questions using the public course. Your score does not count toward official credentials.')),
      h('noscript', null, p(tr('启用 JavaScript 后可提交自测并查看解析。','Enable JavaScript to submit your answers and read the explanations.'))),
      h('ol', null, quizzes[c.slug].map(([question, choices]) => h('li', null, h('strong', null, question),
        h('ul', null, choices.map(choice => h('li', null, choice))))))
    ]
    if (l.kind === 'replay') return [
      h('p', {className:'reading-note'}, tr('中文录像 · ','Recording · ') + duration),
      h('noscript', null, p(tr('启用 JavaScript 后可播放录像，也可以直接阅读下一节的配套资料。','Enable JavaScript to watch the recording, or continue to the next lesson to read the notes.'))),
      p(c.overview || c.description),
      h('h2', null, tr('讲座要点','Key points')), h('ul', null, c.outcomes.map(item => h('li', null, item)))
    ]
    if (!nodes?.length) throw new Error('Missing public body: ' + lessonPath(c,l))
    return blocks(nodes, outline)
  }

  function readerPage(c, l, lessons, nodes, duration) {
    const index = lessons.indexOf(l)
    const article = l.kind === 'article'
    const outline = []
    const body = reading(c, l, nodes, outline, duration)
    const key=c.slug+'/'+l.slug
    if(!english&&!summaries[key])throw Error('Missing Chinese lesson summary: '+key)
    const current = lesson => lesson === l ? {className:'active', 'aria-current':'page'} : {}
    const sidebar = article
      ? h('section', {className:'nav-section'}, h('h2', null, tr('本页目录','On this page')),
        h('ol', null, outline.map(({id, label}) => h('li', null, link('#' + id, label)))))
      : c.sections.map(group => h('section', {className:'nav-section'}, h('h2', null, group.title),
        h('ol', null, group.lessons.map(item => h('li', null,
          link(lessonPath(c, item), item.title, undefined, current(item)))))))
    const title = article ? c.title : l.title
    const next = lessons[index+1], prev = lessons[index-1]
    const source = l.kind === 'guide' || l.kind === 'quiz' ? c.source : l.source
    return frame(h('main', {className:'reader-page', id:'main-content'},
      h('aside', {className:'lesson-sidebar'}, h('nav', {className:'lesson-list', 'aria-label':article ? tr('本页目录','On this page') : tr('章节目录','Lessons')}, sidebar)),
      h('article', {className:'reader-content'},
        h('header', {className:'lesson-heading'}, box('lesson-breadcrumb',
          link(areaPath(topics.get(c.area)), topics.get(c.area).title), !article && link(coursePath(c), c.title)),
          h('h1', null, title)),
        !english && h(Takeaway,{text:summaries[key]}),
        l.audio && h('noscript', null, h('p', {className:'reading-note'},
          tr('请启用 JavaScript 收听本节讲解。','Enable JavaScript to listen to this lesson.'),
          ' · ',durationLabel(narration(l,tr('zh','en'))))),
        l.video && l.kind !== 'replay' && box('reading-tabs', link('#reading', tr('阅读图文','Read'), 'button'),
          h('noscript', null, h('small', {className:'listen'}, tr('播放视频需启用 JavaScript。','Enable JavaScript to watch the video.')))),
        h('div', {id:'reading',className:'reading-body'}, body),
        !english && h('p',{className:'lesson-source'},h(Byline,{path:lessonPath(c,l),lang})),
        h('nav', {className:'bottom-steps', 'aria-label':tr('章节导航','Lesson navigation')},
          prev ? link(lessonPath(c,prev), tr('上一节','Previous'), 'button', {rel:'prev'})
            : link(article ? '/catalog' : coursePath(c), article ? tr('课程目录','Catalog') : tr('课程详情','Course details'), 'button'),
          next ? link(lessonPath(c,next), l.kind === 'replay' ? next.title : tr('下一节','Next'), 'button primary', {rel:'next'})
            : link('/', tr('返回首页','Back home'), 'button primary')))), c, source)
  }

  const listOf = list => ({'@type':'ItemList', numberOfItems:list.length,
    itemListElement:list.map((c, index) => ({'@type':'ListItem', position:index+1, name:c.title, url:origin + local(coursePath(c))}))})

  function learningResource(c, l, name, description) {
    const article = l.kind === 'article'
    const kinds = {quiz:tr('中文自测','Practice quiz'), guide:tr('本站中文导读','Independent study guide'), replay:tr('录像课','Recorded webinar'), lesson:l.title === tr('课程笔记','Course notes') ? tr('课程笔记','Course notes') : tr('图文课程','eLearning')}
    return {
      '@type':article ? 'Article' : 'LearningResource',
      ...(article ? {headline:name} : {learningResourceType:kinds[l.kind],
        isPartOf:{'@id':origin + local(coursePath(c)) + '#content'}}),
      name, description, image:origin + checkedImage(c.cover), inLanguage:locale, isAccessibleForFree:true,
      isBasedOn:sourceURL(['quiz','guide'].includes(l.kind) ? c.source : l.source)
    }
  }

  const root = [tr('Grok 大学','Grok University'),'/'], catalog = [tr('课程目录','Catalog'), '/catalog']
  const choose = slug => courses.get(slug)
  yield {path:'/', name:tr('Grok 大学','Grok University'), title:tr('Grok University 中文站 · Grok 大学免费课程与普通话配音','Grok University · AI Foundations, Grok Bot and Grok Build'),
    description:tr('用中文学习 AI 基础、Grok Bot 与 Grok Build。独立中文学习站提供图文课程、中文配音录像、课程笔记和自测练习，支持跨设备续学。','Study AI foundations, Grok Bot and Grok Build with free courses, original English recordings, audio lessons and independent practice quizzes.'),
    cover:choose(sections[0].resources[0]), crumbs:[], html:homePage()}
  for(const page of studyPages(lang)){
    const {path,title,description}=page
    const entity={'@type':'Article',headline:title,description,inLanguage:locale,isAccessibleForFree:true,
      editor:{'@type':'Person',name:editor},dateModified:modified(local(path))}
    yield {path,name:title,title:title+tr(' · Grok 大学中文站',' · Grok University'),description,
      cover:choose(sections[0].resources[0]),crumbs:[root,[title,path]],entity,html:frame(h(StudyArticle,{page,lang}))}
  }
  for (const t of [null, ...sections]) {
    const list = t ? library.filter(c => c.area === t.area) : library
    const name = t ? t.title + tr('课程目录',' catalog') : catalog[0]
    const description = t ? topicsIntro[t.route] : tr('浏览 Grok 大学的中文图文课、录像课和文章，按 AI 基础能力、Grok Bot 与 Grok Build 主题选择学习内容。','Browse Grok University courses, recorded webinars and articles on AI fluency, Grok Bot and Grok Build.')
    const crumbs = t ? [root, catalog, [t.title,areaPath(t)]] : [root,catalog]
    yield {path:t ? areaPath(t) : '/catalog', name, title:name+tr(' · Grok 大学中文课程',' · Grok University'), description,
      cover:choose((t || sections[0]).resources[0]), crumbs, entity:listOf(list), html:catalogPage(t,list,name,description)}
  }
  for (const c of library) {
    const path = coursePath(c)
    const t = topics.get(c.area)
    const crumbs = [root, catalog, [t.title, areaPath(t)]]
    const lessons = c.sections.flatMap(s => s.lessons)
    const data = load('lessons/'+slug(c.slug))
    if (c.kind !== 'article') {
      crumbs.push([c.title,path])
      const curriculum = c.type === 'eLearning'
      const entity = {
        '@type':curriculum ? 'Course' : 'LearningResource', name:c.title, description:c.description,
        ...(curriculum ? {provider:{'@type':'Organization', name:siteTitle, url:origin+local('/')}} : {learningResourceType:tr('录像课','Recorded webinar')}),
        isAccessibleForFree:true, inLanguage:locale, isBasedOn:sourceURL(c.source), image:origin + checkedImage(c.cover),
        teaches:c.outcomes, hasPart:lessons.map(l => ({'@id':origin + local(lessonPath(c,l)) + '#content', name:l.title}))
      }
      yield {path, name:c.title, title:c.title+' · '+types[c.type]+tr(' · Grok 大学',' · Grok University'), description:c.description,
        cover:c, crumbs, entity, html:detailPage(c, lessons)}
    }
    for (const lesson of lessons) {
      const route = lessonPath(c, lesson)
      const main = recording(lesson)
      const duration = main ? durationLabel(main) : ''
      if (lesson.kind === 'replay' && !duration) throw new Error('Missing recording: ' + route)
      const nodes = data[lesson.slug]
      const article = lesson.kind === 'article'
      const name = article ? c.title : lesson.title + ' · ' + c.title
      const describe=english?englishDescription:describeLesson
      const description = describe(c,lesson,words(nodes || []),duration)
      yield {path:route, name, title:name+tr(' · Grok 大学中文课程',' · Grok University'), description, cover:c,
        crumbs:[...crumbs,[article ? c.title : lesson.title, route]], entity:learningResource(c,lesson,name,description),
        html:readerPage(c, lesson, lessons, nodes, duration)}
    }
  }
}
