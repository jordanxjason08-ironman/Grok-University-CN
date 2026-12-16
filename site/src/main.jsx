import {t,localPath} from './locale.mjs'
import React,{lazy,Suspense,useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Header,Footer,useTitle,areaRoutes,resources,store} from './ui'
import {StudyArticle,studyPages} from './study.mjs'
import {Catalog,Detail,Home} from './catalog'
import {installRoutes,routeFrom,syncMetadata} from './routes.mjs'
import './styles.css'
import './learning.css'

const Reader=lazy(()=>import('./reader'))
const Account=lazy(()=>import('./account'))

function StudyPage({page}){
  useTitle(page.title)
  return <><Header/><StudyArticle page={page}/><Footer/></>
}

function Route({route}) {
  const [name,params]=route.split('?')
  const [page,slug,chapter]=name.split('/').filter(Boolean)
  const course=resources.find(c=>c.slug===slug)
  const lesson=course?.lessons.find(l=>l.slug===chapter)
  if(page==='home'||!page)return <Home/>
  const study=studyPages().find(item=>item.path===name)
  if(study)return <StudyPage page={study}/>
  if(page==='catalog'&&(!slug||areaRoutes[slug]))return <Catalog initialArea={areaRoutes[slug]}/>
  if(page==='course' && course && course.kind!=='article')return <Detail course={course}/>
  if(page==='course'&&course||page==='learn'&&lesson)return <Reader course={course} lesson={lesson||course.lessons[0]} view={new URLSearchParams(params).get('view')}/>
  if(page==='account'&&[undefined,'login','register','reset','recover-code'].includes(slug))return <Account mode={slug} from={new URLSearchParams(params).get('from')}/>
  return <><Header/><main className="notice"><h1>{t('找不到这个页面','Page not found')}</h1><a href={localPath('/catalog')} className="button">{t('返回课程目录','Back to catalog')}</a></main></>
}

class Boundary extends React.Component {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    return this.state.failed?<main role="alert" className="notice"><h1>{t('页面未能加载','This page couldn’t load')}</h1><p>{t('请检查连接后刷新，已同步的学习记录仍然保留。','Check your connection and refresh. Your synced progress is safe.')}</p><button className="button" onClick={()=>location.reload()}>{t('刷新页面','Refresh page')}</button> <a href={localPath('/')}>{t('返回首页','Back home')}</a></main>:this.props.children
  }
}
function App(){
  const [route,setRoute]=useState(()=>routeFrom(location))
  useEffect(()=>syncMetadata(route),[route])
  useEffect(()=>{
    history.scrollRestoration='manual'
    const change=route=>{
      setRoute(route)
      window.scrollTo(0,0)
      if(store.state.user && store.state.status==='ok')void store.refresh()
    }
    const detach=installRoutes(change)
    const reload=()=>{if(!document.hidden)void store.refresh()}
    const restore=e=>{if(e.persisted)reload()}
    const tick=setInterval(()=>{if(store.state.user && store.state.status==='ok')reload()},15000)
    void store.refresh()
    window.addEventListener('online',reload)
    window.addEventListener('focus',reload)
    window.addEventListener('pageshow',restore)
    document.addEventListener('visibilitychange',reload)
    return ()=>{
      clearInterval(tick)
      detach()
      window.removeEventListener('online',reload)
      window.removeEventListener('focus',reload)
      window.removeEventListener('pageshow',restore)
      document.removeEventListener('visibilitychange',reload)
    }
  },[])
  return <Boundary key={route}><a className="skip-link" href="#main" onClick={e=>{
    e.preventDefault();const main=document.querySelector('main');if(main){main.tabIndex=-1;main.focus()}
  }}>{t('跳到主要内容','Skip to main content')}</a><Suspense fallback={<main role="status" className="notice">{t('正在载入…','Loading…')}</main>}><Route route={route}/></Suspense></Boundary>
}
const root=createRoot(document.getElementById('root'))
root.render(<App/>)
