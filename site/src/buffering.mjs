// A long replay can have several MiB of MP4 sample tables before its first
// frame. Replacing the source mid-index discards all of those bytes. Give
// a still-loading index one bounded extension, never a stalled connection.
export function watchBuffering(el,{route,replay,resuming,recover,notify}){
  let warning,deadline,interrupted=false,extended=false
  function clear(){
    clearTimeout(warning)
    clearTimeout(deadline)
    warning=deadline=undefined
    extended=false
    notify(false)
  }
  function fallback(){
    extended=false
    clearTimeout(deadline)
    recover()
  }
  function check(){
    if(route==='cdn' && replay && !extended && !interrupted &&
        el.readyState===el.HAVE_NOTHING && el.networkState===el.NETWORK_LOADING){
      extended=true
      deadline=setTimeout(fallback,7500)
    }else fallback()
  }
  function wait(){
    if(warning!==undefined || el.ended || (el.paused&&!resuming()))return
    warning=setTimeout(()=>{if(el.seeking||el.readyState<2)notify(true)},6000)
    if(route==='cdn'||route==='oss')deadline=setTimeout(check,route==='cdn'?7500:14000)
  }
  function stalled(){
    interrupted=true
    if(extended)fallback()
  }
  const listeners={
    play:wait,waiting:wait,seeking:wait,playing:clear,canplay:clear,seeked:clear,
    pause(){if(!resuming())clear()},
    progress(){interrupted=false},
    stalled
  }
  for(const [event,handle] of Object.entries(listeners))el.addEventListener(event,handle)
  if(resuming() || (!el.paused && el.readyState<3))wait()
  return ()=>{
    clearTimeout(warning)
    clearTimeout(deadline)
    for(const [event,handle] of Object.entries(listeners))el.removeEventListener(event,handle)
  }
}

// Metadata-only preload can leave just a fraction of a second buffered.
// Request a small head start on a visible lesson, then restore the default
// hint. Browsers choose the actual range size and may fetch more or less.
export function preloadVideo(el){
  const doc=el.ownerDocument, view=doc.defaultView
  const network=view.navigator.connection
  if(doc.hidden || doc.prerendering || network?.saveData || network?.type==='cellular' ||
      ['slow-2g','2g'].includes(network?.effectiveType) || view.matchMedia('(prefers-reduced-data: reduce)').matches)return
  const listeners={loadeddata:check,canplay:check,progress:check,play:stop,error:stop}
  const timeout=setTimeout(stop,6500)
  function check(){
    const ranges=el.buffered,at=el.currentTime
    for(let i=0;i<ranges.length;i++){
      if(ranges.start(i)<=at+.2 && ranges.end(i)>=at+6)return stop()
    }
  }
  function stop(){
    clearTimeout(timeout)
    for(const [event,handle] of Object.entries(listeners))el.removeEventListener(event,handle)
    doc.removeEventListener('visibilitychange',stop)
    el.preload='metadata'
  }
  for(const [event,handle] of Object.entries(listeners))el.addEventListener(event,handle)
  doc.addEventListener('visibilitychange',stop)
  el.preload='auto'
  return stop
}
