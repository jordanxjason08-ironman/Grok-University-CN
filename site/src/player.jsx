import {t,language as siteLanguage} from './locale.mjs'
import React,{useEffect,useEffectEvent,useLayoutEffect,useRef,useState} from 'react'
import {Icon,loginLink,useLearning} from './ui'
import {recordings,durationLabel} from './video.mjs'
import {usePlayback} from './playback'
import {preloadVideo,watchBuffering} from './buffering.mjs'
import './player.css'

// Keep captions outside the picture while inline. On a small screen break long
// English cues into timed phrases instead of wrapping or losing words.
function phrases(text,width,measure) {
  if(!text.includes(' ')||measure(text)<=width)return [text]
  const result=[]
  let line=''
  for(const word of text.split(' ')) {
    if(line && measure(line+' '+word)>width){result.push(line);line=''}
    line+=(line?' ':'')+word
  }
  result.push(line)
  return result
}

function useCaptions(ref,track,words,language,source,attempt,onFailure) {
  useLayoutEffect(()=>{
    const el=ref.current, text=words.current, node=track.current, active=node?.track
    if(!el)return
    const context=document.createElement('canvas').getContext('2d')
    let fullscreen=false, last, lines=[], size=18, width=0
    const measure=value=>context.measureText(value).width
    function draw() {
      if(!text)return
      const cue=active?.activeCues?.[0]
      if(!cue || fullscreen){text.textContent='';last=null;return}
      if(last!==cue) {
        last=cue
        const raw=cue.getCueAsHTML().textContent
        lines=language==='en'?phrases(raw,width,measure):[raw]
      }
      const ratio=(el.currentTime-cue.startTime)/(cue.endTime-cue.startTime)
      const current=lines[Math.max(0,Math.min(lines.length-1,Math.floor(lines.length*ratio)))]
      if(text.textContent===current)return
      text.textContent=current
      text.style.fontSize=Math.min(size,size*width/Math.max(1,measure(current)))+'px'
    }
    function resize() {
      if(!text)return
      const style=getComputedStyle(text.parentElement)
      size=parseFloat(style.fontSize)
      context.font=style.fontWeight+' '+size+'px '+style.fontFamily
      width=Math.max(1,text.parentElement.clientWidth-24)
      last=null
      text.textContent=''
      draw()
    }
    function tracks() {
      // Some of the original MP4s also carry embedded subtitles.
      for(const t of el.textTracks) {
        const wanted=t===active?(fullscreen?'showing':'hidden'):'disabled'
        if(t.mode!==wanted)t.mode=wanted
      }
      draw()
    }
    function mode(event) {
      fullscreen=event.type==='webkitbeginfullscreen'||document.fullscreenElement===el
      tracks()
    }
    // WebKit may re-enable a native track after a source change. Keep just
    // one line inline, but let the native fullscreen player draw its own.
    const changed=()=>{if(!fullscreen)tracks()}
    const loaded=()=>{onFailure(!active.cues?.length);tracks()}
    const failed=()=>onFailure(true)
    const observer=new ResizeObserver(resize)
    if(text)observer.observe(text.parentElement)
    node?.addEventListener('error',failed)
    node?.addEventListener('load',loaded)
    el.textTracks.addEventListener('addtrack',tracks)
    el.textTracks.addEventListener('change',changed)
    el.addEventListener('loadedmetadata',tracks)
    el.addEventListener('timeupdate',draw)
    active?.addEventListener('cuechange',draw)
    document.addEventListener('fullscreenchange',mode)
    el.addEventListener('webkitbeginfullscreen',mode)
    el.addEventListener('webkitendfullscreen',mode)
    resize()
    tracks()
    if(node?.readyState===3)failed()
    return ()=>{
      observer.disconnect()
      node?.removeEventListener('error',failed)
      node?.removeEventListener('load',loaded)
      el.textTracks.removeEventListener('addtrack',tracks)
      el.textTracks.removeEventListener('change',changed)
      el.removeEventListener('loadedmetadata',tracks)
      el.removeEventListener('timeupdate',draw)
      active?.removeEventListener('cuechange',draw)
      document.removeEventListener('fullscreenchange',mode)
      el.removeEventListener('webkitbeginfullscreen',mode)
      el.removeEventListener('webkitendfullscreen',mode)
    }
  },[ref,track,words,language,source,attempt,onFailure])
}

function Select({label,value,onChange,children}) {
  return <label className="player-select"><span>{label}</span>
    <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{children}</select>
    <Icon name="down"/>
  </label>
}

function Movie({video,course,lesson,focusClip}) {
  const ref=useRef(null), track=useRef(null), words=useRef(null)
  const {playback,user,status}=useLearning()
  const record=playback[video.id]
  const [language,setLanguage]=useState(siteLanguage)
  const [caption,setCaption]=useState(siteLanguage)
  const [cover,setCover]=useState(!record || record.ended)
  const hasLite=import.meta.env.COURSE_STREAM_IDS.includes(video.id)
  const [quality,setQuality]=useState(hasLite?'lite':'standard')
  const [failed,setFailed]=useState(false)
  const [stalled,setStalled]=useState(false)
  const [captionFailed,setCaptionFailed]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const [alternate,setAlternate]=useState(false)
  const primary=import.meta.env.COURSE_CDN_BUILD?'cdn':'oss'
  const [route,setRoute]=useState(primary)
  const nextRoute=route==='cdn'?'oss':route==='oss'?'local':null
  const [needsAvc]=useState(()=>video.av1&&!document.createElement('video').canPlayType('video/mp4; codecs="av01.0.08M.08, opus"'))
  const fallback=video.av1 && (!!needsAvc!==alternate)
  const path='/media/'+video.id+'/'
  const suffix=quality==='standard'?(fallback?'-avc':''):'-'+quality
  const src=path+language+suffix+'.mp4'+(route==='cdn'?'?cdn=1':route==='local'?'?fallback=1':'')
  const clip=video.slot==='clip'
  const name=clip?lesson.title+t(' · 操作演示',' · Demo'):lesson.kind==='replay'?course.title:lesson.title
  const {events,transfer,pendingPlay,restart,playing,point,notice}=usePlayback(ref,video,user?.id,record)
  useCaptions(ref,track,words,caption,src,attempt,setCaptionFailed)
  // Suspense can construct a video in a detached tree. A cache hit there can
  // finish before React connects its listeners. Load only after attachment.
  const preload=route==='cdn'&&!clip&&quality===(hasLite?'lite':'standard')
  useLayoutEffect(()=>{
    const el=ref.current
    const stop=preload?preloadVideo(el):undefined
    if(el.getAttribute('src')!==src)el.src=src
    return stop
  },[src,preload])
  // A failed request may never emit an error. Switch only when playback is
  // actually waiting, never just because the browser paused metadata prefetch.
  const resuming=useEffectEvent(()=>pendingPlay())
  const recoverWait=useEffectEvent(()=>{
    const el=ref.current
    if(el&&(!el.paused||pendingPlay())&&!el.ended&&el.readyState<3&&nextRoute&&!failed)change(setRoute,nextRoute)
  })
  useEffect(()=>watchBuffering(ref.current,{
    route:import.meta.env.COURSE_MEDIA_BACKUP?route:null,
    replay:lesson.kind==='replay',resuming,recover:recoverWait,notify:setStalled
  }),[route,src,attempt,lesson.kind])
  useEffect(()=>{
    if(!focusClip||!clip)return
    const frame=requestAnimationFrame(()=>ref.current?.closest('[data-clip]')?.scrollIntoView({block:'center'}))
    return ()=>cancelAnimationFrame(frame)
  },[focusClip,clip])
  function change(set,value) {
    transfer()
    if(set!==setRoute)setRoute(primary)
    setFailed(false)
    setStalled(false)
    set(value)
  }
  function error() {
    if(import.meta.env.COURSE_MEDIA_BACKUP&&nextRoute&&ref.current?.error?.code!==3){
      change(setRoute,nextRoute)
      return
    }
    if(quality==='lite'){change(setQuality,'standard');return}
    if(video.av1&&!alternate){change(setAlternate,true);return}
    setFailed(true)
  }
  function retry() {
    transfer()
    setFailed(false)
    setStalled(false)
    setCaptionFailed(false)
    setAttempt(n=>n+1)
    if(route!==primary)setRoute(primary)
    else ref.current.load()
  }
  return <div className="course-movie" data-video={video.id} data-clip={clip?'true':undefined}>
    {clip && <div className="clip-heading"><Icon name="video"/>{t('操作演示 ','Demo ')}<span>{t('原片无声','Silent original')}</span></div>}
    <div className="movie-frame">
      <video ref={ref} controls playsInline preload="metadata" aria-label={name} poster={cover?path+'poster.jpg':undefined}
        {...events} onPlay={()=>{setCover(false);events.onPlay()}} onSeeking={()=>setCover(false)}
        style={{aspectRatio:video.width+' / '+video.height}} onError={error}>
        {caption!=='off' && <track ref={track} key={caption+attempt} kind="subtitles" srcLang={caption}
          label={caption==='zh'?t('中文','Chinese'):'English'} src={path+caption+'.vtt'}/>}
      </video>
      {caption!=='off'&&!captionFailed&&!failed&&<div className="movie-captions" lang={caption}><span ref={words}/></div>}
      {failed&&<div className="movie-error" role="alert">{t('这段视频暂时无法播放。请检查网络后重试，已保存的进度会保留。','This video won’t play. Check your connection and retry. Your saved progress is safe. ')}<button className="button" onClick={retry}>{t('重新载入视频','Reload video')}</button></div>}
    </div>
    {stalled&&!failed&&<p className="movie-warning" role="status">{t('视频还在缓冲，请检查网络或','Still buffering. Check your connection or ')}<button className="text-link" onClick={retry}>{t('重新载入视频','Reload video')}</button>{t('。','.')}</p>}
    <div className="movie-toolbar">
      {!clip && <Select label={t('配音','Audio')} value={language} onChange={value=>change(setLanguage,value)}>
        <option value="zh">{t('中文','Chinese')}</option><option value="en">{t('英文原声','Original English')}</option>
      </Select>}
      <Select label={t('字幕','Captions')} value={caption} onChange={value=>{setCaptionFailed(false);setCaption(value)}}>
        <option value="zh">{t('中文','Chinese')}</option><option value="en">{t('英文','English')}</option><option value="off">{t('关闭','Close')}</option>
      </Select>
      {(hasLite||video.hd)&&<Select label={t('画质','Quality')} value={quality} onChange={v=>change(setQuality,v)}>
        {hasLite&&<option value="lite">{t('流畅','Data saver')}</option>}
        <option value="standard">{t('原版','Original')}</option>
        {video.hd&&<option value="hd">{t('高清','HD')}</option>}
      </Select>}
      <div className="movie-status">
        {!user?<a href={loginLink()}>{t('登录后可跨设备续看','Sign in to resume on other devices')}</a>:
          playing?<span>{status==='ok'&&record?t('进度已同步','Progress synced'):status==='pending'?t('保存中…','Saving…'):''}</span>:
          (point||record?.ended||notice)&&<>
            <span>{notice||(record?.ended?t('已看完','Finished'):t('看到 ','Resume at ')+point)}</span>
            {!failed&&<button className="text-link" onClick={restart}>{record?.ended?t('再看一遍','Watch again'):t('从头播放','Start over')}</button>}
          </>}
      </div>
    </div>
    {captionFailed&&<p role="alert" className="movie-warning">{t('字幕载入失败，视频可继续播放。','Captions couldn’t load. The video can keep playing. ')}<button className="text-link" onClick={()=>{setCaptionFailed(false);setAttempt(n=>n+1)}}>{t('重新载入字幕','Reload captions')}</button></p>}
  </div>
}

export default function Player({initial,lesson,course,focusClip}) {
  const {ready}=useLearning()
  const versions=recordings(lesson).filter(v=>v.slot===initial.slot)
  const [edition,setEdition]=useState()
  const video=edition||initial
  if(!ready)return <p role="status">{t('正在读取播放位置…','Loading playback position…')}</p>
  return <>
    {versions.length>1&&<div className="movie-versions">
      <Select label={t('录像版本','Recording')} value={video.id} onChange={id=>setEdition(versions.find(v=>v.id===id))}>
        {versions.map(v=><option key={v.id} value={v.id}>{v.origin==='extended'?t('含完整问答','Full Q&A'):t('课程站版','Course edit')} · {durationLabel(v)}</option>)}
      </Select>
      <span>{video.origin==='extended'?t('同场公开回放，包含后半场问答。','Public replay of the same session with the full Q&A.'):t('本版在提问中途结束。切换版本可观看完整问答。','This edit ends during a question. Switch to the full replay for the complete Q&A.')}</span>
    </div>}
    {(video.id==='25'||video.id==='27') && <p className="movie-note">{t('录制时，Grok Build 还叫 Cursor。录像中沿用当时的名称。','Grok Build was called Cursor when this session was recorded. You’ll hear that name throughout.')}</p>}
    {video.id==='26' && <p className="movie-note">{t('本课按原站剪辑，在讲者介绍如何记住用户偏好后结束。','This course edit ends after the speaker explains how to remember user preferences.')}</p>}
    <Movie key={video.id} video={video} course={course} lesson={lesson} focusClip={focusClip}/>
  </>
}
