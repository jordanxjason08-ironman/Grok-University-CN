// Generate the GitHub index from the same reviewed pages as the site.
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import home from '../content/zh-CN/home.json' with {type: 'json'}
import {localPath} from '../site/src/locale.mjs'
import {origin, publicPages} from './seo/pages.mjs'

const file = new URL('../docs/CATALOG.md', import.meta.url)
const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--check'))
  throw new Error('Usage: node tools/catalog.mjs [--check]')

// publicPages returns the same unprefixed path for each language.
const pages = english => [...publicPages(english)].filter(p => /^\/(course|learn)\//.test(p.path))
const zh = pages(false)
const en = new Map(pages(true).map(p => [p.path, p]))
const groups = Map.groupBy(zh, p => p.cover.slug)
const lessonCount = zh.filter(p => p.path.startsWith('/learn/')).length
const sourceLabels = {
  eLearning: '原版自学课 / Original course',
  'Recorded webinar': '原版讲座 / Original webinar',
  Article: '原文 / Original article'
}
const additions = {quiz: '本站自测 / Project quiz', guide: '本站导读 / Project guide'}

function titles(page) {
  const other = en.get(page.path)
  if (!other || other.entity.isBasedOn !== page.entity.isBasedOn)
    throw new Error('Missing translation or mismatched source for ' + page.path)
  en.delete(page.path)
  const label = p => p.crumbs.at(-1)[0].replace(/[\\[\]*_`<>]/g, '\\$&')
  return `[${label(page)}](${origin + page.path}) · [${label(other)}](${origin + localPath(page.path, 'en')})`
}

const lines = [
  '# Grok University 中文课程索引 · Bilingual lesson index', '',
  '[中文说明](../README.zh-CN.md) · [English README](../README.md) · [来源与许可 / Credits](../NOTICE.md)', '',
  `按主题查找 ${groups.size} 项资源和 ${lessonCount} 个课节页。点击中文或英文标题即可学习，引用时可对照原站链接。本站独立编写了自测与导读。`, '',
  `Browse ${lessonCount} lesson pages across ${groups.size} courses, recorded webinars and articles. Select a Chinese or English title to study, or follow a source link to Grok University. The quizzes and study guides are original to this project.`, '',
  home.sections.map(t => `[${t.area}](#${t.route})`).join(' · '), ''
]

for (const topic of home.sections) {
  lines.push('## ' + topic.area, '')
  const all = [...groups.keys()].filter(slug => groups.get(slug)[0].cover.area === topic.area)
  // Feature the same starting points as the homepage, then include the rest of the topic.
  for (const slug of new Set([...topic.resources, ...all])) {
    if (!all.includes(slug)) throw new Error('Unexpected resource in ' + topic.area + ': ' + slug)
    const [first, ...chapters] = groups.get(slug)
    const course = first.cover
    const source = sourceLabels[course.type]
    const lessons = course.sections.flatMap(s => s.lessons)
    const article = course.kind === 'article'
    if (!source || (article ? lessons.length !== 1 || chapters.length : lessons.length !== chapters.length))
      throw new Error('Review resource type and lessons for ' + slug)
    lines.push(`### <a name="${slug}"></a>${titles(first)}`, '',
      `[${source}](${first.entity.isBasedOn})`, '')
    for (const [i, page] of chapters.entries()) {
      const lesson = lessons[i]
      if (!page.path.endsWith('/' + lesson.slug)) throw new Error('Check lesson order at ' + page.path)
      const credit = additions[lesson.kind] || `[原站 / Source](${page.entity.isBasedOn})`
      lines.push(`${i + 1}. ${titles(page)} · ${credit}`)
    }
    if (chapters.length) lines.push('')
  }
}
if (en.size) throw new Error('Unlisted pages: ' + [...en.keys()].join(', '))

const result = lines.join('\n')
if (args[0] === '--check') {
  if (!existsSync(file) || readFileSync(file, 'utf8') !== result)
    throw new Error('docs/CATALOG.md is missing or out of date. Run node tools/catalog.mjs to regenerate it.')
} else {
  writeFileSync(file, result)
}
console.log(`docs/CATALOG.md · ${groups.size} resources · ${lessonCount} lessons · zh-CN + en`)
