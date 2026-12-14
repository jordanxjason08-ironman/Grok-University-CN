import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preloadVideo,watchBuffering} from '../site/src/buffering.mjs'

function setup(t,options={}){
  t.mock.timers.enable({apis:['setTimeout']})
  const {route='cdn',replay=true,resuming=()=>false}=options
  const el=Object.assign(new EventTarget(),{
    NETWORK_LOADING:2,HAVE_NOTHING:0,networkState:2,readyState:0,paused:true,ended:false
  })
  const result={warnings:[],fallbacks:0}
  const stop=watchBuffering(el,{route,replay,resuming,
    notify:value=>result.warnings.push(value),recover:()=>result.fallbacks++})
  const emit=name=>el.dispatchEvent(new Event(name))
  const play=()=>{el.paused=false;emit('play');emit('waiting')}
  t.after(stop)
  return {el,result,play,emit,stop,tick:ms=>t.mock.timers.tick(ms)}
}

test('长讲座正在读索引时保留原连接，能播放后不再切换',t=>{
  const {play,tick,emit,el,result}=setup(t)
  play()
  tick(6000)
  assert.deepEqual(result.warnings,[true])
  tick(1500)
  assert.equal(result.fallbacks,0)
  tick(2300)
  el.readyState=3
  emit('canplay')
  tick(14000)
  assert.deepEqual(result.warnings,[true,false])
  assert.equal(result.fallbacks,0)
})

test('重复等待和下载事件不能无限延长首次等待',t=>{
  const {play,tick,emit,result}=setup(t)
  play()
  tick(7200)
  emit('waiting')
  tick(300)
  tick(7499)
  emit('progress')
  emit('waiting')
  assert.equal(result.fallbacks,0)
  tick(1)
  emit('stalled')
  assert.equal(result.fallbacks,1)
})

for(const [name,options,prepare,deadline] of [
  ['正课',{replay:false},()=>{},7500],
  ['长视频中途等待',{},({el})=>{el.readyState=2},7500],
  ['连接已中断',{},({emit})=>emit('stalled'),7500],
  ['浏览器已停止加载',{},({el})=>{el.networkState=1},7500],
  ['OSS 备用线路',{route:'oss'},()=>{},14000]
]){
  test(name+'沿用原换线时间',t=>{
    const f=setup(t,options)
    f.play()
    prepare(f)
    f.tick(deadline-1)
    assert.equal(f.result.fallbacks,0)
    f.tick(1)
    assert.equal(f.result.fallbacks,1)
  })
}

test('延长期内实际中断则立即恢复，重连只触发一次',t=>{
  const {play,tick,emit,result}=setup(t)
  play()
  tick(7500)
  emit('stalled')
  assert.equal(result.fallbacks,1)
  emit('stalled')
  tick(15000)
  assert.equal(result.fallbacks,1)
})

test('预读和学员暂停不换线，换课后取消所有旧计时器',t=>{
  const {play,tick,emit,el,result,stop}=setup(t)
  emit('waiting')
  tick(30000)
  assert.deepEqual(result,{warnings:[],fallbacks:0})
  play()
  tick(7500)
  el.paused=true
  emit('pause')
  tick(20000)
  play()
  stop()
  tick(30000)
  assert.equal(result.fallbacks,0)
})

test('换源途中保留播放意图，站内最后一路仅提示缓冲',t=>{
  const {tick,result}=setup(t,{route:'local',resuming:()=>true})
  tick(30000)
  assert.deepEqual(result,{warnings:[true],fallbacks:0})
})

function video({connection={},hidden=false,reduced=false}={}){
  const ownerDocument=Object.assign(new EventTarget(),{
    hidden,defaultView:{navigator:{connection},matchMedia:()=>({matches:reduced})}
  })
  return Object.assign(new EventTarget(),{ownerDocument,preload:'metadata',currentTime:25})
}

test('只按当前时间点的连续缓冲判断是否已预读足够',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const el=video(),stop=preloadVideo(el)
  assert.equal(el.preload,'auto')
  el.buffered={length:3,start:i=>[0,24,120][i],end:i=>[12,26,247][i]}
  el.dispatchEvent(new Event('progress'))
  assert.equal(el.preload,'auto')
  el.buffered.end=i=>[12,31,247][i]
  el.dispatchEvent(new Event('canplay'))
  assert.equal(el.preload,'metadata')
  stop()
})

test('超时、播放、加载错误、切到后台和切课均结束预读',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  for(const event of ['timeout','play','error','hide','cleanup']){
    const el=video(),stop=preloadVideo(el)
    t.mock.timers.tick(6499)
    assert.equal(el.preload,'auto')
    if(event==='timeout')t.mock.timers.tick(1)
    else if(event==='hide')el.ownerDocument.dispatchEvent(new Event('visibilitychange'))
    else if(event==='cleanup')stop()
    else el.dispatchEvent(new Event(event))
    assert.equal(el.preload,'metadata',event)
  }
})

test('省流、蜂窝、低速及后台标签页不主动预读片头',()=>{
  for(const options of [{hidden:true},{reduced:true},{connection:{saveData:true}},
      {connection:{type:'cellular'}},{connection:{effectiveType:'2g'}},{connection:{effectiveType:'slow-2g'}}]){
    const el=video(options)
    assert.equal(preloadVideo(el),undefined)
    assert.equal(el.preload,'metadata')
  }
})
