import {t,localPath} from './locale.mjs'
import {Byline,Takeaway,StudyLinks} from './study.mjs'
import summaries from '../../content/zh-CN/takeaways.json'
import {navigate} from './routes.mjs'
import React,{useState,useEffect,useMemo,useRef,lazy,Suspense} from 'react'
import {Header,Icon,useLearning,learnLink,useTitle,loginLink,store,SyncStatus} from './ui'
import {Blocks,headings} from './blocks'
import {Discussion} from './social'
import {Narration} from './narration'
import {lessonState,recordings} from './video.mjs'
import guidesZh from '../../content/zh-CN/guides.json'
import guidesEn from '../../content/en/guides.json'
const guides=t(guidesZh,guidesEn)

const Quiz=lazy(()=>import('./quiz'))
const Player=lazy(()=>import('./player'))
const sources=import.meta.glob('../../content/{zh-CN,en}/lessons/*.json',{import:'default'})
const cache=new Map()
const none=[]
function useDocument(course,lesson){
  const needs=(lesson.kind==='lesson'||lesson.kind==='article')
  const [items,setItems]=useState(cache.get(course.slug))
  const [error,setError]=useState(false)
  useEffect(()=>{
    let alive=true
    if(needs && !items){
      sources['../../content/'+t('zh-CN','en')+'/lessons/'+course.slug+'.json']()
        .then(data=>{cache.set(course.slug,data);if(alive)setItems(data)})
        .catch(()=>{if(alive)setError(true)})
    }
    return ()=>{alive=false}
  },[needs,items,course.slug])
  return {nodes:items?.[lesson.slug]||none,loading:needs&&!items,error:error||(needs&&items&&!items[lesson.slug])}
}

function useReading(lesson,active,uid,focusClip) {
  useEffect(()=>{
    if(!uid || !active || lesson.kind==='replay')return
    let timer
    const old=store.snapshot().rows[lesson.id]
    const readable=lesson.kind!=='quiz'
    let last=old?.position||0
    let target=last
    let reading=!focusClip
    const engage=()=>{reading=true}
    const endOfText=()=>{
      const steps=document.querySelector('.bottom-steps')
      return (steps?steps.getBoundingClientRect().bottom+scrollY:document.documentElement.scrollHeight)-innerHeight
    }
    const frame=requestAnimationFrame(()=>{
      const end=endOfText()
      if(!focusClip && readable && !old?.completed && last>0 && end>0)window.scrollTo(0,Math.round(last*end))
    })
    if(!focusClip&&!old?.completed)store.save(lesson.id,{position:last},uid)
    const commit=()=>{
      clearTimeout(timer)
      if(target<=last)return
      last=target
      store.save(lesson.id,{position:target},uid)
    }
    const move=()=>{
      if(!reading||!readable||old?.completed||document.activeElement?.closest('#discussion'))return
      const end=endOfText()
      if(end<80)return
      target=Math.max(target,Math.min(1,Math.round(scrollY/end*1000)/1000))
      if(target>last){clearTimeout(timer);timer=setTimeout(commit,650)}
    }
    window.addEventListener('scroll',move,{passive:true})
    window.addEventListener('pagehide',commit)
    const actions=['wheel','touchmove','keydown']
    if(focusClip)for(const event of actions)window.addEventListener(event,engage,{passive:true})
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll',move)
      window.removeEventListener('pagehide',commit)
      for(const event of actions)window.removeEventListener(event,engage)
      commit()
    }
  },[lesson,active,uid,focusClip])
}

function ArticleRating({lesson,uid,value}) {
  const [rating,setRating]=useState(null)
  const selected=rating||value
  return <div className="article-rating"><span>{t('这篇文章对你有帮助吗？','Was this article helpful?')}</span>
    <div>{[1,2,3,4,5].map(n=><button key={n} aria-label={n+t(' 星',' stars')} aria-pressed={selected===n}
      onClick={()=>{setRating(n);if(uid)store.save(lesson.id,{rating:n},uid)}} className={n<=selected?'selected':''}><Icon name="star"/></button>)}</div>
    {selected&&<small role="status">{t('你选了 ','You selected ')}{selected}{t(' 星。',' stars.')}{!uid&&<>{t('本次评价未保存，请','Your rating hasn’t been saved. Please ')}<a href={loginLink()} className="under">{t('登录','Sign in')}</a>{t('后重新评分。',' and rate it again.')}</>}</small>}
  </div>
}
export default function Reader({course,lesson,view}) {
  const {ready,user,rows,playback,status}=useLearning()
  const {nodes,error,loading}=useDocument(course,lesson)
  const [open,setOpen]=useState(false)
  const [marked,setMarked]=useState(false)
  const outline=useMemo(()=>headings(nodes),[nodes])
  const navButton=useRef(null)
  const {lessons}=course
  const index=lessons.indexOf(lesson)
  const prev=lessons[index-1],next=lessons[index+1]
  const article=lesson.kind==='article',replay=lesson.kind==='replay'
  const {primary,done}=lessonState(lesson,rows,playback)
  const clip=recordings(lesson).find(v=>v.slot==='clip')
  const focusClip=!!clip&&view==='clip'
  const watch=!!primary&&(replay || view!=='read'&&!focusClip)
  const title=article?course.title:lesson.title
  const key=course.slug+'/'+lesson.slug
  const summary=t(summaries[key],null)
  const row=rows[lesson.id]
  const finished=done||marked
  useTitle(article?title:title+' · '+course.title)
  useReading(lesson,ready&&!loading&&!error&&!watch,user?.id,focusClip)
  useEffect(()=>{setMarked(false)},[user?.id])
  useEffect(()=>{
    const current=document.querySelector('.lesson-list [aria-current="page"]')
    const list=current?.closest('.lesson-list')
    if(list&&current.offsetTop>list.clientHeight)list.scrollTop=current.offsetTop-list.clientHeight/2
  },[open,lesson])
  function finish(){
    if(!user||finished||!ready||watch||loading||error||replay||lesson.kind==='quiz')return
    setMarked(true)
    store.save(lesson.id,{completed:true,position:1},user.id)
  }
  function jump(id){
    setOpen(false)
    requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'}))
  }
  const mobileLabel=article?t('本页目录','On this page'):t('章节目录','Lessons')
  const audioHost=useRef(null)
  // A source checkout has no media archive. Keep each link on the same lesson and language.
  function liveLink(view) {
    return new URL(learnLink(course,lesson,view),'https://grok.51winwin.com').href
  }
  const player=video=>!import.meta.env.COURSE_LOCAL_MEDIA
    ? <p><a className="button" href={liveLink(video.slot==='clip'?'clip':'video')} target="_blank" rel="noreferrer">
        {t('在中文站观看视频 ↗','Watch on the live site ↗')}
      </a></p>
    : <Suspense fallback={<p role="status">{t('正在载入播放器…','Loading player…')}</p>}>
    <Player key={user?.id||'guest'} initial={video} lesson={lesson} course={course} focusClip={focusClip}/>
  </Suspense>
  return <><Header course={course} /><main className={watch?'reader-page watching':'reader-page'}>
    <div className="mobile-chapter"><button ref={navButton} aria-expanded={open} aria-controls="chapters" onClick={()=>setOpen(!open)}>
      <Icon name="book"/>{mobileLabel}<span>{article?'':(index+1)+' / '+lessons.length}</span><Icon name="down"/></button>
    </div>
    <aside id="chapters" className={'lesson-sidebar '+(open?'is-open':'')} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);navButton.current?.focus()}}}>
      <div className="desktop-audio" ref={audioHost}/>
      <nav className="lesson-list" aria-label={mobileLabel}>
        <div className="sidebar-heading"><Icon name="book"/>{mobileLabel}{!article&&<span>{index+1} / {lessons.length}</span>}</div>
        {article?<div className="article-nav">{[...outline.values()].map(h=><button key={h.id} className={h.level} onClick={()=>jump(h.id)}>{h.title}</button>)}</div>
          :course.sections.map(group=><section key={group.id} className="nav-section"><h2>{group.title}</h2>
            <ol>{group.lessons.map(l=><li key={l.id}>
              <a className={l===lesson?'active':''} href={learnLink(course,l)} aria-current={l===lesson?'page':undefined} onClick={()=>setOpen(false)}>
                <span>{l.title}</span>
                {lessonState(l,rows,playback).done && <small aria-label={t('已完成','Completed')}><Icon name="check"/></small>}
              </a></li>)}</ol></section>)}
      </nav>
      {user?<div className="side-links"><a href={localPath('/account')}>{t('我的学习','My learning')}</a><SyncStatus/></div>:<a className="login-progress" href={loginLink()}>{t('登录以保存学习进度 ','Sign in to save progress ')}<Icon name="right"/></a>}
    </aside>
    <article className="reader-content">
      <header className="lesson-heading">
        {(!article||finished)&&<div className="lesson-breadcrumb">{!article&&<a href={localPath('/course/'+course.slug)}>{course.title}</a>}
          {finished&&<span>{t('已完成','Completed')}</span>}</div>}
        <h1>{title}</h1>
        {lesson.audio&&(import.meta.env.COURSE_LOCAL_AUDIO
          ? <Narration key={lesson.id} lesson={lesson} sidebar={audioHost}/>
          : <a className="under" href={liveLink('read')} target="_blank" rel="noreferrer">{t('在中文站收听朗读 ↗','Listen on the live site ↗')}</a>)}
        {!article&&<div className="lesson-position">
          <div className="position-track" role="progressbar" aria-label={t('章节位置','Lesson position')} aria-valuenow={index+1} aria-valuemin={1} aria-valuemax={lessons.length}><span style={{width:((index+1)/lessons.length*100)+'%'}}/></div>
          <span>{t('第 ','Lesson ')}{index+1} / {lessons.length}{t(' 节','')}</span>
          <div className="top-steps">{prev&&<a className="button" aria-label={t('上一节','Previous')} href={learnLink(course,prev)}><Icon name="left"/></a>}
            {next&&<a className="button" aria-label={t('下一节','Next')} href={learnLink(course,next)}><Icon name="right"/></a>}</div>
        </div>}
      </header>
      {summary&&<Takeaway text={summary}/>}
      {lesson.video&&!replay && <div className="reading-tabs" aria-label={t('学习方式','Learning mode')}>
        <button aria-pressed={watch} onClick={()=>{if(!watch)navigate(learnLink(course,lesson,'video'))}}>{t('观看视频','Watch')}</button>
        <button aria-pressed={!watch} onClick={()=>{if(watch||focusClip)navigate(learnLink(course,lesson,'read'))}}>{t('阅读图文','Read')}</button>
        {clip&&<button className="clip-link" onClick={()=>{
          if(!focusClip)navigate(learnLink(course,lesson,'clip'))
          else document.querySelector('[data-clip]')?.scrollIntoView({block:'center'})
        }}>{t('操作演示 ','Demo ')}<Icon name="down"/></button>}
      </div>}
      <div className="reading-body">
        {watch?player(primary):
        error?<div className="notice" role="alert"><p>{t('未能载入本节内容，请检查网络后重新载入。已同步的进度仍然保留。','This lesson couldn’t load. Check your connection and reload. Your synced progress is safe.')}</p><button className="button" onClick={()=>location.reload()}>{t('重新载入','Reload')}</button></div>:
        loading?<p role="status">{t('正在载入本节内容…','Loading lesson…')}</p>:
        lesson.kind==='quiz'?<Suspense fallback={t('正在载入自测…','Loading practice quiz…')}><Quiz key={user?.id} course={course} lesson={lesson}/></Suspense>:
        lesson.kind==='guide'?<>
          <p className="reading-note">{t('本站根据原站公开课程介绍编写了这份中文导读和练习。原版讲座笔记需要学员权限，可前往','We wrote this guide and exercise using the public course description. The original webinar notes require learner access. See the ')}<a href={course.source} target="_blank" rel="noreferrer">{t('原站课程','original course')}</a>{t('查阅。',' for details.')}</p>
          {guides[course.slug].map(([h,p])=><section key={h}><h2>{h}</h2><p>{p}</p></section>)}</>:
          <Blocks nodes={nodes} outline={outline} clip={clip&&player(clip)}/>}
      </div>
      {watch&&!replay&&!loading&&!error&&nodes.length>0&&<details className="video-reading">
        <summary>{t('边看边读本节图文','Read along with the video')}</summary>
        <div className="reading-body"><Blocks nodes={nodes} outline={outline}/></div>
      </details>}
      {article&&!loading&&!error && <ArticleRating key={user?.id} uid={user?.id} value={row?.rating} lesson={lesson}/>}
      {!watch&&!replay&&lesson.kind!=='quiz'&&!error&&!loading&&<div className="finish">
        {user?<><button className="button" disabled={finished||!ready} onClick={finish}><Icon name="check"/>{finished?t('已完成','Completed'):t('标记完成','Mark complete')}</button>
          {status!=='error'&&status!=='offline'&&<SyncStatus/>}</>:<a className="under" href={loginLink()}>{t('登录以同步阅读进度','Sign in to sync reading progress')}</a>}
      </div>}
      {user&&lesson.kind==='quiz'&&<div className="quiz-sync"><SyncStatus/></div>}
      <p className="lesson-source">{summary&&<><Byline path={'/learn/'+key}/> · </>}{t('独立中文学习站 · ','Independent learning site · ')}<a className="under" href={lesson.source||course.source} rel="noreferrer" target="_blank">{t('查看原站','View original ')}{article?t('文章','article'):t('课程','course')}</a></p>
      <nav className="bottom-steps" aria-label={t('章节导航','Lesson navigation')}>
        {prev?<a className="button" href={learnLink(course,prev)}><Icon name="left"/>{t('上一节','Previous')}</a>:<a className="button" href={localPath(article?'/catalog':'/course/'+course.slug)}><Icon name="left"/>{article?t('课程目录','Catalog'):t('课程详情','Course details')}</a>}
        {next?<a href={learnLink(course,next)} className="button primary">{replay?next.title:t('下一节','Next')} <Icon name="right"/></a>
          :<a className="button primary" href={localPath(user?'/account':'/')}>{user?t('我的学习','My learning'):t('返回首页','Back home')} <Icon name="right"/></a>}
      </nav>
      <StudyLinks/>
      <Discussion key={lesson.id+':'+(user?.id||'guest')} lesson={lesson} user={user}/>
    </article>
  </main></>
}
