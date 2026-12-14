import {t} from './locale.mjs'
import {useLayoutEffect,useRef,useState} from 'react'
import {store} from './ui'
import {timeLabel} from './video.mjs'

// Programmatic restoration must never write a new checkpoint. In particular,
// loading a source, changing language or leaving an idle tab cannot reset time.
export function usePlayback(ref,video,uid,record) {
  const state=useRef({loaded:false,dirty:false,restoring:false,checkpoint:0,transfer:null})
  const [notice,setNotice]=useState('')
  const [playing,setPlaying]=useState(false)
  const {id,durationMs}=video

  function persist(ended=false) {
    const el=ref.current, s=state.current
    if(!el || !s.loaded || s.restoring || (!ended && (!s.dirty || el.seeking)))return
    s.dirty=false
    s.checkpoint=performance.now()
    store.saveVideo(video,el.currentTime*1000,ended,uid)
  }
  function restore(position) {
    const el=ref.current, s=state.current
    s.dirty=false
    s.restoring=false
    const target=Math.max(0,Math.min(el.duration-.01,position/1000))
    if(Math.abs(el.currentTime-target)>.001) {
      s.restoring=true
      el.currentTime=target
    }
  }
  function transfer() {
    const el=ref.current, s=state.current
    if(s.loaded || (s.intendsPlay&&!s.transfer)) {
      persist()
      s.transfer={position:s.loaded?(el.ended?0:el.currentTime*1000):undefined,
        playing:!el.paused||!!s.intendsPlay,rate:el.playbackRate,
        volume:el.volume,muted:el.muted}
      // The upcoming pause belongs to the source switch, not to the viewer.
      s.intendsPlay=false
      s.loaded=false
      s.dirty=false
      el.pause()
    }
  }
  function metadata() {
    const el=ref.current, s=state.current, swap=s.transfer
    s.loaded=true
    s.transfer=null
    const last=store.snapshot().playback[id]
    s.version=last?.pending?-1:last?.version??0
    if(s.requested!=null){
      const position=s.requested
      s.requested=null
      seek(position)
    }else restore(swap?.position??(last&&!last.ended?last.positionMs:0))
    if(swap) {
      el.playbackRate=swap.rate
      el.muted=swap.muted
      if(el.volume!==swap.volume)el.volume=swap.volume
      if(swap.playing)void el.play().catch(()=>setNotice(t('已切换，点播放继续。','Source changed. Press play to continue.')))
    }
  }
  function seek(ms){
    const s=state.current,el=ref.current
    if(!s.loaded){
      s.requested=ms
      if(el.networkState!==el.NETWORK_LOADING)el.load()
      return
    }
    s.restoring=false
    el.currentTime=Math.min(ms/1000,el.duration)
  }
  useLayoutEffect(()=>{
    const s=state.current, el=ref.current
    if(!s.loaded || !record || record.pending || record.version<=s.version)return
    s.version=record.version
    if(record.remote) {
      s.dirty=false
      el.pause()
      restore(record.ended?0:record.positionMs)
      setNotice(record.ended?t(video.slot==='audio'?'其他设备已听完':'其他设备已看完','Finished on another device'):t(`已同步到 ${timeLabel(record.positionMs)}`,`Synced to ${timeLabel(record.positionMs)}`))
    }
  },[record,ref])
  useLayoutEffect(()=>{
    const el=ref.current
    const leave=()=>persist()
    const hide=()=>{if(document.hidden)leave()}
    window.addEventListener('pagehide',leave)
    document.addEventListener('visibilitychange',hide)
    return ()=>{
      leave()
      state.current.loaded=false
      el.pause()
      el.removeAttribute('src')
      el.load()
      window.removeEventListener('pagehide',leave)
      document.removeEventListener('visibilitychange',hide)
    }
  },[video,uid])
  function start() {
    state.current.dirty=true
    state.current.checkpoint=performance.now()
    setPlaying(true)
    setNotice('')
  }
  function tick() {
    const s=state.current, el=ref.current
    if(!s.loaded || s.restoring || el.paused || el.seeking || el.ended)return
    s.dirty=true
    if(performance.now()-s.checkpoint>=5000)persist()
  }
  function seeked() {
    const s=state.current
    if(!s.loaded)return
    if(s.restoring){s.restoring=false;return}
    setNotice('')
    s.dirty=true
    persist(ref.current.ended)
  }
  function play() {
    const el=ref.current,s=state.current
    s.intendsPlay=true
    if(el&&s.transfer) {
      s.transfer.playing=true
      s.transfer.volume=el.volume
      s.transfer.muted=el.muted
    }
  }
  function pause() {
    setPlaying(false)
    const el=ref.current
    if(!el || el.error || el.ended)return
    const s=state.current
    if(s.transfer&&s.intendsPlay&&el.paused)s.transfer.playing=false
    s.intendsPlay=false
    persist()
  }
  function ended() {
    state.current.intendsPlay=false
    setPlaying(false)
    persist(true)
  }
  function restart() {
    const el=ref.current
    el.currentTime=0
    void el.play().catch(()=>setNotice(t('已回到开头，点播放继续。','Back at the start. Press play to continue.')))
  }
  const point=record&&!record.ended&&record.positionMs>0&&record.positionMs<durationMs?timeLabel(record.positionMs):''
  // A source switch pauses the old element until the new metadata arrives.
  // Keep that intention available even if loading the next source never finishes.
  const pendingPlay=()=>!!state.current.transfer?.playing
  return {playing,transfer,pendingPlay,restart,seek,point,notice,
    events:{onPlay:play,onLoadedMetadata:metadata,onPlaying:start,
      onTimeUpdate:tick,onSeeked:seeked,onPause:pause,onEnded:ended}}
}
