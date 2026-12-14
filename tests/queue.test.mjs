import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ProgressStore} from '../site/src/sync.mjs'
function storage(){
 const m=new Map()
 return {key:i=>[...m.keys()][i],get length(){return m.size},getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}
}
test('离线队列跨刷新、切换用户、版本冲突及恢复后去重',async()=>{
  const disk=storage()
  let current='alice',online=false,writes=[]
  const api=async(path,op)=>{
    if(path==='/me')return {user:{id:current}}
    if(path==='/progress')return {account:current,records:[]}
    if(!online)throw Error('offline')
    writes.push({...op})
    if(!op.expectedVersion)throw {status:409,conflict:true,record:{version:2,position:.85,completed:true}}
    return {record:{version:3,position:.85,completed:true,lesson:op.lesson}}
  }
  const a=new ProgressStore(api,disk)
  await a.refresh()
  a.save('lesson',{position:.72},current)
  await new Promise(r=>setImmediate(r))
  assert.equal(disk.length,1);assert.equal(a.state.status,'offline')
  await a.changeUser(null)
  const b=new ProgressStore(api,disk)
  current='bob';online=true
  await b.refresh()
  b.save('lesson',{position:.55},'alice')
  assert.equal(writes.length,0);assert.deepEqual(b.state.rows,{})
  current='alice';await b.refresh()
  assert.equal(writes.length,2);assert.equal(writes[1].expectedVersion,2)
  assert.equal(writes[0].operationId,writes[1].operationId)
  assert.equal(b.state.rows.lesson.position,.85);assert.equal(disk.length,0)
  await b.refresh();assert.equal(writes.length,2)
})
test('会话失效时清空界面并保留原用户待同步记录',async()=>{
  const disk=storage()
  const s=new ProgressStore(async path=>{
    if(path==='/me')return {user:{id:'old'}}
    if(path==='/progress')return {account:'old',records:[{lesson:'x',version:2}]}
    throw {status:401}
  },disk)
  await s.refresh();s.save('x',{completed:true},'old')
  await new Promise(r=>setImmediate(r))
  assert.equal(s.state.status,'expired');assert.deepEqual(s.state.rows,{})
  assert.equal(disk.length,1)
})

const wait=()=>new Promise(resolve=>setImmediate(resolve))
const movie={id:'08',lesson:'lesson',durationMs:57000}
const videoRow=(positionMs,version)=>({video:'08',lesson:'lesson',positionMs,version,updated:version,completed:false,ended:false})
test('视频断网重试只保存一次未确认写入和最新位置，恢复时与其他账号隔离',async()=>{
  const disk=storage()
  let uid='alice',latest,connected=false
  const writes=[]
  const api=async(path,op,method)=>{
    if(path==='/me')return {user:{id:uid}}
    if(path==='/progress')return {account:uid,records:[],playback:latest&&uid==='alice'?[latest]:[]}
    assert.equal(path,'/playback/08')
    assert.equal(method,'PUT')
    writes.push({...op})
    if(!connected){
      latest=videoRow(op.positionMs,1) // committed, but the response was lost
      throw Error('offline')
    }
    if(writes[0].operationId===op.operationId)return {record:latest,repeated:true}
    assert.equal(op.expectedVersion,latest.version)
    latest=videoRow(op.positionMs,latest.version+1)
    return {record:latest}
  }
  const first=new ProgressStore(api,disk)
  await first.refresh()
  first.saveVideo(movie,5000,false,uid)
  await wait()
  for(const ms of [6500,15000,31000,7200])first.saveVideo(movie,ms,false,uid)
  assert.equal(disk.length,2)
  assert.equal(first.state.playback['08'].positionMs,7200)
  await first.changeUser(null)
  assert.deepEqual(first.state.playback,{})
  uid='bob';connected=true
  const opened=new ProgressStore(api,disk)
  await opened.refresh()
  opened.saveVideo(movie,4500,false,'alice')
  assert.deepEqual(opened.state.playback,{})
  assert.equal(writes.length,1)
  uid='alice'
  await opened.refresh()
  assert.equal(latest.positionMs,7200)
  assert.equal(latest.version,2)
  assert.equal(disk.length,0)
  assert.equal(writes.length,3)
  assert.equal(writes[0].operationId,writes[1].operationId)
  assert.equal(opened.state.status,'ok')
})

test('另一设备已更新时，旧的离线视频位置及其后续写入都不能覆盖新进度',async()=>{
  const disk=storage()
  const latest=videoRow(14100,3)
  let online=false,attempts=0
  const api=async(path,item)=>{
    if(path==='/me')return {user:{id:'a'}}
    if(path==='/progress')return {account:'a',records:[],playback:online?[latest]:[videoRow(3100,1)]}
    attempts++
    if(!online)throw Error('offline')
    if(item.expectedVersion<3)throw {status:409,conflict:true,record:latest}
    return {record:videoRow(item.positionMs,4)}
  }
  const s=new ProgressStore(api,disk)
  await s.refresh()
  s.saveVideo(movie,10000,false,'a')
  await wait()
  s.saveVideo(movie,50000,false,'a')
  online=true
  await s.refresh()
  assert.equal(attempts,2)
  assert.equal(s.state.playback['08'].positionMs,14100)
  assert.ok(s.state.playback['08'].remote)
  assert.equal(disk.length,0)
  s.saveVideo(movie,2200,false,'a')
  await wait()
  assert.equal(s.state.playback['08'].positionMs,2200)
  assert.equal(s.state.playback['08'].version,4)
})

test('旧会话的延迟响应不能带回播放记录',async()=>{
  let complete
  const api=async path=>{
    if(path==='/me')return {user:{id:'a'}}
    if(path==='/progress')return {account:'a',records:[]}
    return new Promise(resolve=>{complete=resolve})
  }
  const s=new ProgressStore(api,storage())
  await s.refresh()
  s.saveVideo(movie,2500,false,'a')
  await s.changeUser(null)
  complete({record:videoRow(2500,1)})
  await wait()
  assert.deepEqual(s.state.playback,{})
  assert.equal(s.state.status,'guest')
})

test('离线看完后重播，重开时即便存储乱序也能保留完成状态和最新位置',async()=>{
  const disk=storage()
  let online=false, row
  const writes=[]
  const api=async(path,item)=>{
    if(path==='/me')return {user:{id:'a'}}
    if(path==='/progress')return {account:'a',records:[],playback:[]}
    if(!online)throw Error('offline')
    assert.equal(item.expectedVersion,row?.version??0)
    row={...videoRow(item.positionMs,item.expectedVersion+1),completed:item.ended||!!row?.completed,ended:item.ended}
    writes.push(item.positionMs)
    return {record:row}
  }
  const s=new ProgressStore(api,disk)
  await s.refresh()
  s.saveVideo(movie,10000,false,'a')
  await wait()
  s.saveVideo(movie,57000,true,'a')
  s.saveVideo(movie,4500,false,'a')
  s.saveVideo(movie,2100,false,'a')
  assert.equal(disk.length,3)
  await s.changeUser(null)
  online=true
  const reverse={...disk,key:i=>disk.key(disk.length-1-i)}
  const second=new ProgressStore(api,reverse)
  await second.refresh()
  assert.deepEqual(writes,[10000,57000,2100])
  assert.ok(row.completed&&!row.ended)
  assert.equal(second.state.playback['08'].positionMs,2100)
  assert.equal(disk.length,0)
})
