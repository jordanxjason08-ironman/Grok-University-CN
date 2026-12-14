import {t,language} from './locale.mjs'
import videos from '../../content/zh-CN/videos.json' with {type:'json'}
import audio from '../../content/zh-CN/narrations.json' with {type:'json'}

const byNarration=new Map(audio.map(v=>[v.lesson+':'+v.lang,v]))
export function narration(lesson,lang=language){
  return byNarration.get(lesson.id+':'+lang)
}

const byLesson=new Map()
for(const video of videos) {
  if(!byLesson.has(video.lesson))byLesson.set(video.lesson,[])
  byLesson.get(video.lesson).push(video)
}
export function recordings(lesson) {
  return byLesson.get(lesson.id)||[]
}
export function timeLabel(ms) {
  const seconds=Math.floor(Math.max(0,ms)/1000)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .slice(seconds>=3600?0:1).map(n=>String(n).padStart(2,'0')).join(':')
}
// Total running times round to the nearest second. Resume points never round forward.
export function durationLabel(video) {
  return timeLabel(Math.round(video.durationMs/1000)*1000)
}
export function videoTitle(video) {
  if(video?.slot==='clip')return t('操作演示','Demo')
  if(video?.origin==='extended')return t('含完整问答','Full Q&A')
  return t('观看录像','Watch recording')
}
export function lessonState(lesson,rows,playback) {
  const reading=rows[lesson.id]
  const list=recordings(lesson)
  const main=list.filter(v=>v.slot==='main')
  const latest=items=>items.filter(v=>playback[v.id])
    .sort((a,b)=>playback[b.id].updated-playback[a.id].updated)[0]
  const primary=latest(main)||main.find(v=>v.origin==='extended')||main[0]
  const track=narration(lesson)
  const other=narration(lesson,language==='zh'?'en':'zh')
  const recent=latest(track?[...list,track]:list)
  const last=playback[recent?.id]
  const listening=recent?.slot==='audio'
  const watching=!!last && (listening || !reading || last.updated>=reading.updated)
  const done=!!reading?.completed || main.some(v=>playback[v.id]?.completed) ||
    !!playback[track?.id]?.completed || !!playback[other?.id]?.completed
  const view=watching?recent.slot==='clip'?'clip':'video':reading&&primary?'read':''
  const continuing=watching&&!last.ended
  return {primary,done,view:listening?'':view,listening,continuing,
    updated:Math.max(last?.updated||0,reading?.updated||0,playback[other?.id]?.updated||0),
    point:continuing?timeLabel(last.positionMs):'',
    label:watching && (recent.slot==='clip'||lesson.kind==='replay')?videoTitle(recent):lesson.title}
}

export function progress(course,rows,playback) {
  const state=course.lessons.map(l=>lessonState(l,rows,playback))
  const count=state.filter(item=>item.done).length
  const total=state.length
  const latest=state.reduce((a,b)=>b.updated>a.updated?b:a)
  const index=state.indexOf(latest)
  const recent=latest.updated?course.lessons[index]:null
  let target=index
  if(recent && latest.done && !latest.continuing && count<total) {
    const needs=item=>!item.done
    target=state.findIndex((item,i)=>i>index&&needs(item))
    if(target<0)target=state.findIndex(needs)
  }
  return {...state[target],resume:course.lessons[target],count,total,recent,updated:latest.updated}
}
