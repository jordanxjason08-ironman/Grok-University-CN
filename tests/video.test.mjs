import {test} from 'node:test'
import assert from 'node:assert/strict'
import library from '../content/zh-CN/library.json' with {type:'json'}
import {recordings,progress,lessonState,timeLabel,durationLabel} from '../site/src/video.mjs'
const uploads=[
  {
    "course": "grok-bot-for-customer-support",
    "lesson": "bebc6f48-12a2-471b-96d0-5b947a48e02d",
    "page": "https://learn.grok.com/learn/course/grok-bot-for-customer-support/watch-the-recorded-webinar/watch-the-recording",
    "id": "24",
    "playerTime": "31:24"
  },
  {
    "course": "grok-bot-for-enterprise-teams",
    "lesson": "4d1d20ca-4bcd-4d74-a174-8be9424e5c25",
    "page": "https://learn.grok.com/learn/course/grok-bot-for-enterprise-teams/watch-the-recorded-webinar/watch-the-recording",
    "id": "25",
    "playerTime": "55:16"
  },
  {
    "course": "grok-bot-for-gtm-from-prospecting-to-customer-calls",
    "lesson": "5e70bafb-581e-45fe-a270-fe887c4c4f62",
    "page": "https://learn.grok.com/learn/course/grok-bot-for-gtm-from-prospecting-to-customer-calls/watch-the-recorded-webinar/watch-the-recording",
    "id": "26",
    "playerTime": "53:02"
  },
  {
    "course": "grok-build-for-admins",
    "lesson": "a769ab3b-a7bd-46bb-8923-d79b9ff10aac",
    "page": "https://learn.grok.com/learn/course/grok-build-for-admins/watch-the-recorded-webinar/watch-the-recording",
    "id": "27",
    "playerTime": "56:23"
  }
]

const course=slug=>({slug,lessons:library.find(c=>c.slug===slug).sections.flatMap(g=>g.lessons)})
const movie=(updated,positionMs,ended=false)=>({updated,positionMs,ended,completed:ended})

test('同一节阅读、正片和演示分别续学，演示结束不能完成正片',()=>{
  const c=course('coding-agents')
  const l=c.lessons.find(l=>l.slug==='understanding-your-codebase')
  assert.deepEqual(recordings(l).map(v=>v.id),['08','09'])
  const rows={[l.id]:{updated:3,position:.7}}
  const playback={'08':movie(1,100000),'09':movie(2,2800,true)}
  let result=progress(c,rows,playback)
  assert.equal(result.count,0)
  assert.equal(result.view,'read')
  assert.equal(result.resume.id,l.id)
  playback['09']=movie(4,1500)
  result=progress(c,rows,playback)
  assert.equal(result.view,'clip')
  assert.equal(result.point,'00:01')
  playback['08']=movie(5,60000)
  result=progress(c,rows,playback)
  assert.equal(result.point,'01:00')
  assert.equal(result.view,'video')
  playback['08']=movie(6,265000,true)
  result=progress(c,rows,playback)
  assert.equal(result.count,1)
  assert.equal(result.resume.slug,'developing-features')
  playback['08']={...movie(7,31000),completed:true}
  result=progress(c,rows,playback)
  assert.equal(result.count,1)
  assert.equal(result.resume.id,l.id)
  assert.equal(result.point,'00:31')
})

test('完整问答优先，重看课程站短版时准确返回最近版本，已完成数不重复',()=>{
  const c=course('rules-skills-and-mcps'), l=c.lessons[0]
  assert.equal(lessonState(l,{},{}).primary.id,'21B')
  const playback={'21B':movie(1,3300000,true),'21':movie(2,720000)}
  const result=progress(c,{},playback)
  assert.equal(result.count,1)
  assert.equal(result.total,2)
  assert.equal(result.primary.id,'21')
  assert.equal(result.point,'12:00')
  playback['21']=movie(3,1620000,true)
  assert.equal(progress(c,{},playback).count,1)
  assert.equal(progress(c,{},playback).resume,c.lessons[1])
})

test('四个学员版播放器的课程、原片时长和章节一一对应，看片计入各自课程',()=>{
  for(const upload of uploads) {
    const c=course(upload.course)
    const l=c.lessons.find(item=>item.id===upload.lesson)
    assert.equal(l.source,upload.page)
    const list=recordings(l)
    assert.equal(list.length,1)
    assert.equal(list[0].id,upload.id)
    assert.equal(list[0].origin,'course')
    assert.equal(durationLabel(list[0]),upload.playerTime)
    const state=progress(c,{}, {[upload.id]:movie(1,list[0].durationMs,true)})
    assert.equal(state.count,1)
    assert.equal(state.total,c.lessons.length)
    assert.equal(state.resume.kind,'guide')
  }
})

test('Grok Build 和 Grok Bot 管理员课各自续看，完成录像后进入中文导读',()=>{
  const build=course('grok-build-for-admins'),bot=course('grok-bot-for-admins')
  const playback={'27':movie(1,7200),'17':movie(2,65000)}
  assert.equal(progress(build,{},playback).point,'00:07')
  assert.equal(progress(bot,{},playback).point,'01:05')
  playback['27']=movie(3,3383403,true)
  assert.equal(progress(build,{},playback).count,1)
  assert.equal(progress(build,{},playback).total,2)
  assert.equal(progress(bot,{},playback).count,0)
  assert.equal(timeLabel(3909001),'01:05:09')
})

test('两种讲解分别续听。读过正文不抹掉收听位置，听完任意一种只记一次完成',()=>{
  const c=course('directing-agents')
  const l=c.lessons[0]
  const rows={[l.id]:{updated:10,position:.3}}
  const playback={'audio-02-en':movie(11,32123),'audio-02-zh':movie(9,67890)}
  const result=progress(c,rows,playback)
  assert.equal(result.resume,l)
  assert.equal(result.point,'01:07')
  assert.equal(result.listening,true)
  assert.equal(result.view,'')
  assert.equal(result.primary,undefined)
  playback['audio-02-en']=movie(12,238440,true)
  assert.equal(progress(c,rows,playback).count,1)
  playback['audio-02-zh']=movie(14,256000,true)
  assert.equal(progress(c,rows,playback).count,1)
  assert.equal(progress(c,rows,playback).resume,c.lessons[1])
})
