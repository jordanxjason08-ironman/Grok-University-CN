import {t,language,chooseLanguage,english,localPath} from './locale.mjs'
import React, {useEffect, useState, useSyncExternalStore} from 'react'
import {StudyLinks} from './study.mjs'
import {routeFrom} from './routes.mjs'
import libraryZh from '../../content/zh-CN/library.json'
import libraryEn from '../../content/en/library.json'
import {ProgressStore} from './sync.mjs'

export const store = new ProgressStore()
export const useLearning = () => useSyncExternalStore(store.subscribe,store.snapshot)
export const resources = (english?libraryEn:libraryZh).map(course => ({
  ...course, lessons:course.sections.flatMap(group=>group.lessons)
}))
export const types = { eLearning:t('图文课程','eLearning'), 'Recorded webinar':t('录像课','Recorded webinar'), Article:t('文章','Article') }
export const areas = { 'AI Fluency':t('AI 基础能力','AI Fluency'), 'Grok Bot':'Grok Bot', 'Grok Build':'Grok Build' }
export const learnLink = (course,lesson,view) => localPath('/learn/'+course.slug+'/'+lesson.slug+(view?'?view='+view:''))
export const allLessons = course => course.lessons
export const areaRoutes = { 'ai-fluency':'AI Fluency', 'grok-bot':'Grok Bot', 'grok-build':'Grok Build' }
export const loginLink = () => localPath('/account/login')+'?from='+encodeURIComponent(routeFrom(location)==='/'?'/home':routeFrom(location))
export function useTitle(text,full=false) {
  useEffect(()=>{
    const canonical=document.querySelector('link[rel=canonical][data-seo]')
    if(!canonical||new URL(canonical.href).pathname!==localPath(routeFrom(location).split('?')[0]))
      document.title=full?text:text+t(' · Grok 中文课程',' · Grok University')
  },[text,full])
}
export function Icon({ name, ...props }) {
  const paths = {
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/></>,
    book: <><path d="M12 5v15M3 4.5c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5v14c-3-1-6-.5-9 1.5-3-2-6-2.5-9-1.5z" /></>,
    course: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M9 21h6M12 17v4m-2-13 4 2-4 2z" /></>,
    video: <><rect x="3" y="5" width="13" height="14" rx="2" /><path d="m16 10 5-3v10l-5-3z" /></>,
    file: <><path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6" /></>,
    left: <path d="m14 6-6 6 6 6M8 12h12" />,
    right: <path d="m10 6 6 6-6 6M4 12h12" />,
    down: <path d="m6 9 6 6 6-6" />,
    audio: <><path d="m11 4-6 5H2v6h3l6 5zM15 8c2 2 2 6 0 8M18 5c4 4 4 10 0 14" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    sync: <><path d="M20 7a9 9 0 0 0-15-2L2 8m0-6v6h6M4 17a9 9 0 0 0 15 2l3-3m0 6v-6h-6" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    tag: <><path d="m3 3 8 0 10 10-8 8L3 11z" /><circle cx="7" cy="7" r="1" /></>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" fill="currentColor" stroke="none" />,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.book}</svg>;
}

export function DiscussionJump(){
  return <button type="button" className="discussion-jump" aria-controls="discussion" onClick={()=>{
    const target=document.getElementById('discussion')
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'start'})
  }}>{t('本节讨论 ','Discussion ')}<Icon name="down"/></button>
}

function Language(){
  const label=t('网站语言','Site language')
  return <label className="language-picker" title={label}>
    <Icon name="globe"/><span aria-hidden="true">{t('中文','English')}</span><Icon name="down"/>
    <select aria-label={label} value={language} onChange={e=>chooseLanguage(e.target.value)}>
      <option value="auto">{t('按当前地区选择','Choose by region')}</option>
      <option value="zh" lang="zh-CN">中文</option>
      <option value="en" lang="en">English</option>
    </select>
  </label>
}

export function Header({course,hideLanguage=false}) {
  const {user,status}=useLearning()
  const account=<a rel="nofollow" href={user?localPath('/account'):loginLink()} className="home-sign-in">{user?t('我的学习','My learning'):t('登录','Sign in')}</a>
  return <>
    {course ? <header className="site-header reader-header">
      <a className="brand" href={localPath('/catalog')}><Icon name="left" />{t('课程目录','Catalog')}</a>
      <a className="header-course" href={localPath(course.kind==='article'?'/':'/course/'+course.slug)}>{course.kind==='article'?t('Grok 大学','Grok University'):course.title}</a>
      <DiscussionJump/>
      <Language/>
      {account}
    </header> : <header className="course-home-header">
      <a className="university-name" href={localPath('/')}>{t('Grok 大学','Grok University')}</a>
      <nav aria-label={t('课程导航','Course navigation')}><a href={localPath('/catalog')}><span className="nav-wide">{t('浏览全部课程','Browse all resources')}</span><span className="nav-short">{t('课程目录','Catalog')}</span></a></nav>
      {!hideLanguage&&<Language/>}
      {account}
    </header>}
    {['expired','offline','error'].includes(status) && <div className="service-status"><SyncStatus /></div>}
  </>
}
export function SyncStatus() {
  const {status,message,user}=useLearning()
  if(status==='expired')return <a className="under" href={loginLink()}>{message}</a>
  if(message)return <span role="status">{message} <button className="text-link" onClick={()=>store.refresh()}>{t('重试','Retry')}</button></span>
  if(!user)return null
  return <span className="sync" role="status"><Icon name={status==='ok'?'check':'sync'} />{status==='ok'?t('进度已同步','Progress synced'):status==='pending'?t('待同步','Sync pending'):t('正在读取进度','Loading progress')}</span>
}
export function Footer() {
  return <footer className="site-footer"><span>{t('Grok 大学 · 独立中文学习站','Grok University · Independent learning site')}</span>
    <StudyLinks/>
    <a href="https://learn.grok.com/catalog" target="_blank" rel="noreferrer">{t('查看原站课程 ','View original courses ')}<Icon name="right" /></a></footer>
}
export function Copy({text,label=t('复制','Copy')}) {
  const [notice,setNotice]=useState('')
  useEffect(()=>{if(notice){const timer=setTimeout(()=>setNotice(''),2600);return ()=>clearTimeout(timer)}},[notice])
  return <button type="button" className="text-link" onClick={async()=>{
    try {await navigator.clipboard.writeText(text);setNotice(t('已复制','Copied'))}
    catch {setNotice(t('请选中文字后复制','Select the text and copy it'))}
  }} aria-live="polite">{notice||label}</button>
}
