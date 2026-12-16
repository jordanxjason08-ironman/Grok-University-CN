// Use the same study aids for static HTML and interactive reading.
import {createElement as h} from 'react'
import {language,localPath} from './locale.mjs'
import zh from '../../content/zh-CN/resources.json' with {type:'json'}
import en from '../../content/en/resources.json' with {type:'json'}

export const studyPages=(lang=language)=>lang==='en'?en:zh
export const editor='Jason Wang'
// All public editions acquired new permanent links on this date. Override individual
// pages when their editorial content changes. Rebuilding must not advance lastmod.
const revisions = {}
export const modified=path=>revisions[path]??'2026-12-16'

const navigation=[
  ['/learning-paths','学习路线','Learning paths'],
  ['/glossary','术语表','Glossary'],
  ['/faq','常见问题','FAQ']
]
export function StudyLinks({lang=language,current}){
  return h('nav',{className:'study-links','aria-label':lang==='en'?'Study resources':'学习资料'},
    navigation.map(([path,cn,en])=>h('a',{key:path,href:localPath(path,lang),
      'aria-current':current===path?'page':undefined},lang==='en'?en:cn)))
}

export function Byline({path,lang=language}){
  const date=modified(localPath(path,lang))
  return h('span',{className:'byline'},lang==='en'?'Site editor ':'本站编辑 ',editor,
    lang==='en'?' · Updated ':' · 更新于 ',h('time',{dateTime:date},date))
}

export function StudyArticle({page,lang=language}){
  const english=lang==='en'
  return h('main',{id:'main-content',className:'study-page'},
    h(StudyLinks,{lang,current:page.path}),
    h('h1',null,page.title),
    h('p',{className:'study-intro'},page.description),
    h(Byline,{lang,path:page.path}),
    page.sections.map(({title,text,links},i)=>h('section',{key:title,id:'topic-'+(i+1)},
      h('h2',null,title),h('p',null,text),
      h('ul',null,links.map(({href,label})=>h('li',{key:href},h('a',{href:localPath(href,lang)},label)))))),
    h('a',{className:'button',href:localPath('/catalog',lang)},english?'Browse all resources':'浏览全部课程'))
}

export function Takeaway({text}){
  return h('section',{className:'takeaway'},h('h2',null,'本节要点'),h('p',null,text))
}
