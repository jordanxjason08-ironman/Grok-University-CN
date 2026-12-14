import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {language,t} from './locale.mjs'
import {Icon,useLearning} from './ui'
import {narration,timeLabel,durationLabel} from './video.mjs'
import {usePlayback} from './playback'
import './narration.css'

const routes=import.meta.env.COURSE_CDN_BUILD?['?cdn=1','','?fallback=1']:
  import.meta.env.COURSE_MEDIA_BACKUP?['','?fallback=1']:['']
const speeds=[.5,.75,1,1.25,1.5,2]

export function Narration({lesson,sidebar}){
  const {ready,user}=useLearning()
  const [lang,setLang]=useState(language)
  const [speed,setSpeed]=useState(1)
  const [muted,setMuted]=useState(false)
  const [target,setTarget]=useState(null)
  const track=narration(lesson,lang)
  useLayoutEffect(()=>{
    if(lesson.kind==='article')return
    const mobile=matchMedia('(max-width:800px)')
    const place=()=>setTarget(mobile.matches?null:sidebar.current)
    place()
    mobile.addEventListener('change',place)
    return ()=>mobile.removeEventListener('change',place)
  },[lesson,sidebar])
  if(!track)return null
  if(!ready)return <span className="sr-only">{t('正在读取收听进度…','Loading listening progress…')}</span>
  // Only the controls move on resize. The playing element stays mounted.
  return <AudioTrack key={track.id+':'+(user?.id||'guest')} {...{track,target,setLang,speed,setSpeed,muted,setMuted}}/>
}

function AudioTrack({track,target,setLang,speed,setSpeed,muted,setMuted}){
  const {user,playback}=useLearning()
  const record=playback[track.id]
  const ref=useRef(null), requested=useRef(false),wanted=useRef(false)
  const {events,transfer,pendingPlay,seek,notice}=usePlayback(ref,track,user?.id,record)
  const [route,setRoute]=useState(0)
  const [elapsed,setElapsed]=useState(null)
  const [active,setActive]=useState(false)
  const [buffering,setBuffering]=useState(false)
  const [failed,setFailed]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [blocked,setBlocked]=useState(false)
  const total=track.durationMs
  const position=Math.min(total,elapsed??(record&&!record.ended?record.positionMs:0))
  const src='/media/audio/'+track.number+'/'+track.lang+'.mp3'+routes[route]

  function recover(){
    if(!ref.current||!requested.current)return
    transfer()
    if(route+1<routes.length){
      setBuffering(true)
      setRoute(route+1)
    }else{
      setBuffering(false)
      setActive(false)
      setFailed(true)
    }
  }
  function play(){
    const el=ref.current
    requested.current=true
    wanted.current=true
    setActive(true)
    setBlocked(false)
    setBuffering(true)
    el.playbackRate=speed
    el.muted=muted
    void el.play().catch(err=>{
      if(el!==ref.current||err.name!=='NotAllowedError')return
      setBlocked(true)
      setBuffering(false)
      setActive(false)
    })
  }
  function toggle(){
    if(!active){play();return}
    wanted.current=false
    ref.current.pause()
    setActive(false)
    setBuffering(false)
  }
  function retry(){
    setFailed(false)
    setRoute(0)
    setAttempt(v=>v+1)
    wanted.current=true
    setActive(true)
    setBuffering(true)
  }
  useLayoutEffect(()=>{
    const el=ref.current
    // Merely opening a lesson must not prefetch a signed URL or a speech file.
    if(!requested.current)return
    el.src=src
    if(wanted.current)play()
    else el.load()
  },[route,attempt])
  function attach(){
    const el=ref.current
    if(!el.hasAttribute('src'))el.src=src
  }
  useEffect(()=>{
    if(!buffering||failed)return
    const timer=setTimeout(()=>{
      if(ref.current?.readyState<3||ref.current?.seeking)recover()
      else setBuffering(false)
    },route===0?9000:15000)
    return ()=>clearTimeout(timer)
  },[route,buffering,attempt,failed])

  const duration=durationLabel(track)
  const current=position===total?duration:timeLabel(position)
  const label=active?t('暂停朗读','Pause narration'):t('播放朗读','Play narration')
  const silence=muted?t('取消静音','Unmute'):t('静音','Mute')
  const controls=<section className="narration" aria-label={t('课程朗读','Lesson narration')} data-audio={track.id}>
    <div className="narration-top">
      <strong>{t('听讲解','Listen')}</strong>
      <label className="sound-choice">
        <span>{track.lang==='zh'?t('中文 · AI 配音','Chinese · AI'):t('英文原声','Original English')}</span>
        <Icon name="down"/>
        <select aria-label={t('朗读语言','Narration language')} value={track.lang}
          onChange={e=>{ref.current.pause();setLang(e.target.value)}}>
          <option value="zh">{t('中文 · AI 配音','Chinese · AI')}</option>
          <option value="en">{t('英文原声','Original English')}</option>
        </select>
      </label>
    </div>
    <div className="sound-bar">
      <button type="button" aria-label={label} title={label} disabled={failed} onClick={()=>{attach();toggle()}}>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
          {active?<path d="M4 3h4v14H4zm8 0h4v14h-4z"/>:<path d="M5 2.8a.7.7 0 0 1 1-.6l11.2 7.2a.7.7 0 0 1 0 1.2L6 17.8a.7.7 0 0 1-1-.6Z"/>}
        </svg>
      </button>
      <span className="sound-time">{current} / {duration}</span>
      <input type="range" min="0" max={total} step="100" value={position} disabled={failed}
        style={{'--heard':(position*100/total)+'%'}} aria-label={t('朗读进度','Narration position')}
        aria-valuetext={current+' / '+duration}
        onChange={e=>{
          requested.current=true
          setBuffering(true)
          attach()
          const at=Number(e.target.value)
          setElapsed(at)
          seek(at)
        }}/>
      <button type="button" title={silence} aria-label={silence} onClick={()=>setMuted(!muted)}>
        {muted?<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m11 4-6 5H2v6h3l6 5zM16 9l6 6M16 15l6-6"/></svg>:<Icon name="audio"/>}
      </button>
      <label className="sound-choice speed">
        {speed}×
        <select aria-label={t('朗读速度','Narration speed')} value={speed}
          onChange={e=>{const rate=Number(e.target.value);setSpeed(rate);ref.current.playbackRate=rate}}>
          {speeds.map(n=><option value={n} key={n}>{n}×</option>)}
        </select>
      </label>
    </div>
    {failed?<p role="alert">{t('音频未能加载。请检查网络后重试，已保存的进度会保留。','Audio couldn’t load. Check your connection and retry. Your saved position is safe.')} <button type="button" className="text-link" onClick={retry}>{t('重试','Retry')}</button></p>:
      (blocked||notice||buffering)&&<p className={buffering?'sr-only':''} role="status">{blocked?t('请点播放继续。','Press play to continue.'):buffering?t('正在加载讲解…','Loading narration…'):notice}</p>}
  </section>
  return <>
    <audio ref={ref} preload="none" muted={muted} lang={track.lang==='zh'?'zh-CN':'en'}
      {...events}
      onPlay={()=>{events.onPlay();setActive(true)}}
      onLoadedMetadata={()=>{events.onLoadedMetadata();ref.current.playbackRate=speed;ref.current.muted=muted}}
      onPlaying={()=>{events.onPlaying();setActive(true);setBuffering(false);setBlocked(false)}}
      onTimeUpdate={e=>{events.onTimeUpdate();if(e.currentTarget.readyState>=1)setElapsed(e.currentTarget.currentTime*1000)}}
      onSeeked={e=>{
        events.onSeeked()
        setElapsed(e.currentTarget.currentTime*1000)
        if(e.currentTarget.paused||e.currentTarget.readyState>=3)setBuffering(false)
      }}
      onCanPlay={e=>{if(e.currentTarget.paused&&!e.currentTarget.seeking)setBuffering(false)}}
      onWaiting={()=>{if(wanted.current)setBuffering(true)}}
      onPause={e=>{events.onPause();if(!e.currentTarget.error&&!pendingPlay()){setActive(false);setBuffering(false)}}}
      onEnded={()=>{events.onEnded();setElapsed(total);setActive(false);setBuffering(false);wanted.current=false}}
      onError={recover}/>
    {target?createPortal(controls,target):controls}
  </>
}
