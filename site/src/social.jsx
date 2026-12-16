import {t,localPath} from './locale.mjs'
import React,{useEffect,useRef,useState} from 'react'
import {loginLink,store} from './ui'
import {request} from './sync.mjs'

import './social.css'

const base='/community/'
// Localize only the system default. Keep names chosen by learners verbatim.
const displayName=profile=>profile?.defaultName||profile?.version===0?t('新同学','New learner'):profile?.name
export function Avatar({profile}){
  if(profile?.ref)return <img className="social-avatar" src={'/api'+base+'avatar/'+profile.ref} loading="lazy" width="36" height="36" alt=""/>
  return <span className="social-avatar" aria-hidden="true">{Array.from(displayName(profile)||t('学','L')).slice(0,2).join('')}</span>
}
// Hold on to a write ID after an ambiguous timeout so a user retry has one effect.
function useWrite(user){
  const pending=useRef(new Map()),running=useRef(false)
  const [busy,setBusy]=useState(false)
  async function write(action,fields,view){
    if(running.current)return
    running.current=true
    setBusy(true)
    const signature=JSON.stringify([action,fields])
    const operationId=pending.current.get(signature)||crypto.randomUUID()
    pending.current.set(signature,operationId)
    if(pending.current.size>16)pending.current.delete(pending.current.keys().next().value)
    try{
      const result=await request(base+action+(view?'?view='+view:''),{account:user.id,operationId,...fields})
      pending.current.delete(signature)
      return result
    }catch(e){
      if(e.status>=400&&e.status<500)pending.current.delete(signature)
      if([401,403].includes(e.status))void store.refresh()
      throw e
    }finally{
      running.current=false
      setBusy(false)
    }
  }
  return {write,busy}
}
async function thumbnail(file,canvas){
  if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error(t('请选择 JPG、PNG 或 WebP 格式的头像。','Choose a JPG, PNG or WebP image.'))
  if(file.size>5*1024*1024)throw Error(t('头像超过 5 MB，请换一张小一些的图片。','This image is over 5 MB. Choose a smaller one.'))
  const image=await createImageBitmap(file).catch(()=>null)
  if(!image)throw Error(t('无法读取这张头像，请重新选择清晰的图片。','This image couldn’t be read. Choose a different picture.'))
  try{
    const side=Math.min(image.width,image.height)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.fillStyle='white'
    ctx.fillRect(0,0,96,96)
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,96,96)
    const rgba=ctx.getImageData(0,0,96,96).data
    const bytes=new Uint8Array(96*96*3)
    for(let i=0,k=0;i<rgba.length;i+=4){
      bytes[k++]=rgba[i]
      bytes[k++]=rgba[i+1]
      bytes[k++]=rgba[i+2]
    }
    return btoa(String.fromCharCode(...bytes))
  }finally{image.close()}
}
export function Profile({user}){
  const [profile,set]=useState(null)
  const [name,changeName]=useState('')
  const [pixels,choose]=useState()
  const [error,setError]=useState(null)
  const [status,tell]=useState('')
  const [reading,start]=useState(false)
  const [reload,retry]=useState(0)
  const canvas=useRef(),input=useRef(),file=useRef()
  const {write,busy}=useWrite(user)
  useEffect(()=>{
    let alive=true
    request(base+'profile',null,'GET',user.id).then(v=>{
      if(!alive)return
      set(v);changeName(displayName(v));choose(undefined);setError(null);tell('')
    }).catch(e=>{
      if(!alive)return
      if([401,403].includes(e.status))void store.refresh()
      setError({field:'load',message:e.status?e.message:t('资料读取失败，请检查网络后重新读取。','Your profile couldn’t load. Check your connection and try again.')})
    })
    return ()=>{alive=false}
  },[reload,user.id])
  async function pick(e){
    const img=e.target.files?.[0]
    if(!img)return
    e.target.value=''
    setError(null);tell('');start(true)
    try{choose(await thumbnail(img,canvas.current))}
    catch(e){setError({field:'avatar',message:e.message})}
    finally{start(false)}
  }
  const dirty=!!profile&&(name!==displayName(profile)||pixels!==undefined)
  async function save(e){
    e.preventDefault()
    if(busy||reading||!dirty)return
    setError(null);tell('')
    if(!name.trim()||[...name.trim()].length>24){
      setError({field:'name',message:name.trim()?t('昵称不能超过 24 个字，请缩短后保存。','Use at most 24 characters for your display name.'):t('请填写希望同学看到的昵称。','Enter the name you want other learners to see.')})
      input.current?.focus()
      return
    }
    try{
      const next=await write('profile',{name,avatar:pixels,version:profile.version})
      if(!next)return
      set(next);changeName(next.name);choose(undefined);tell(t('昵称和头像已保存','Name and picture saved'))
      window.dispatchEvent(new CustomEvent('social-profile',{detail:{owner:user.id,profile:next}}))
    }catch(e){
      setError({field:e.field,message:e.status?e.message:t('未收到保存确认。输入已保留，请检查连接后重试。','The server hasn’t confirmed the save. Your changes are still here. Check your connection and try again.')})
      if(e.field==='name')input.current?.focus()
    }
  }
  const revert=()=>{changeName(displayName(profile));choose(undefined);setError(null);tell('')}
  return <section className="social-profile" aria-labelledby="profile-title">
    <h2 id="profile-title">{t('个人资料','Profile')}</h2>
    {!profile&&!error&&<p role="status">{t('正在读取资料…','Loading profile…')}</p>}
    {profile&&<form onSubmit={save} noValidate>
      <div className="social-picture">
        {pixels===undefined?<Avatar profile={profile}/>:pixels===null?<Avatar profile={{name}}/>:null}
        <canvas hidden={!pixels} ref={canvas} width="96" height="96" aria-label={t('新头像预览','New picture preview')}/>
        <div><input type="file" hidden ref={file} aria-label={t('上传头像','Upload picture')} accept="image/jpeg,image/png,image/webp" onChange={pick}/>
          <button className="text-link" type="button" disabled={busy||reading} onClick={()=>file.current?.click()}>{reading?t('读取中…','Reading…'):t('更换头像','Change picture')}</button>
          {(pixels||pixels!==null&&profile.ref)&&<button type="button" className="text-link" disabled={busy||reading} onClick={()=>{choose(null);tell('');setError(null)}}>{t('移除头像','Remove picture')}</button>}
        </div>
      </div>
      <div className="social-fields">
        <label htmlFor="nickname">{t('昵称 ','Display name ')}<span>{t('必填，最多 24 个字','Required, up to 24 characters')}</span></label>
        <input id="nickname" autoComplete="nickname" value={name} required disabled={busy}
          aria-invalid={error?.field==='name'} aria-describedby={error?.field==='name'?'profile-error':'profile-help'} ref={input}
          onChange={e=>{changeName(e.target.value);tell('');if(error?.field==='name')setError(null)}}/>
        <p id="profile-help">{t('只有登录学员能看到昵称和头像。头像选填，支持 5 MB 以内的 JPG、PNG 或 WebP。仅上传 96 × 96 的缩略图。','Only signed-in learners can see your display name and picture. Pictures are optional. Choose a JPG, PNG or WebP up to 5 MB. Only a 96 × 96 thumbnail is uploaded.')}</p>
        <div className="social-row">
          <button className="button primary" disabled={!dirty||busy||reading}>{busy?t('保存中…','Saving…'):t('保存资料','Save profile')}</button>
          {dirty&&<button type="button" className="text-link" disabled={busy||reading} onClick={revert}>{t('取消修改','Discard changes')}</button>}
          <span role="status">{status}</span>
        </div>
      </div>
    </form>}
    {error&&<p id="profile-error" role="alert">{error.message} {['version','load'].includes(error.field)&&
      <button type="button" className="text-link" onClick={()=>retry(n=>n+1)}>{profile?t('放弃修改，读取最新资料','Discard changes and load latest profile'):t('重新读取','Reload')}</button>}</p>}
  </section>
}

const clock=new Intl.DateTimeFormat(t('zh-CN','en'),{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const labels={chat:t('发送','Send'),question:t('发布问题','Post question'),reply:t('提交回答','Post answer')}
const subjects={chat:t('聊天消息','Chat message'),question:t('问题','Question'),reply:t('回答','Answer')}
const hints={chat:t('和同学聊聊这一节…','Chat about this lesson…'),question:t('哪一点还没弄明白？可以写下具体例子。','What’s still unclear? Share a specific example.'),reply:t('写下你的思路或做法…','Share how you’d approach it…')}
export function Discussion({user,lesson}){
  return <section className="discussion" aria-label={t('本节讨论','Lesson discussion')} id="discussion" tabIndex={-1}>
    {user?<Board user={user} lesson={lesson}/>:
      <><h2>{t('本节讨论','Lesson discussion')}</h2><p className="discussion-hint">{t('登录后，就可以点赞、提问，和同学聊聊这一节。','Sign in to like this course, ask questions and chat with other learners.')}</p>
        <a className="button primary" href={loginLink()}>{t('登录参与讨论','Sign in to join')}</a></>}
  </section>
}

function Board({user,lesson}){
  const [data,setData]=useState()
  const [tab,selectTab]=useState('question')
  const [reply,setReply]=useState(null)
  const [drafts,setDrafts]=useState({})
  const [confirm,ask]=useState(null)
  const [error,report]=useState('')
  const [notice,tell]=useState('')
  const [offline,setOffline]=useState(false)
  const [refresh,renew]=useState(0)
  const [visible,watch]=useState(false)
  const seq=useRef(0),input=useRef(),end=useRef(),pinned=useRef(true)
  const token=useRef(''),composing=useRef(false)
  const {write,busy}=useWrite(user)
  const kind=tab==='chat'?'chat':reply?'reply':'question'
  const slot=kind==='reply'?'reply-'+reply.id:kind
  const text=drafts[slot]||''
  const count=[...text].length
  useEffect(()=>{
    const observer=new IntersectionObserver(([e])=>watch(e.isIntersecting),{rootMargin:'360px'})
    observer.observe(document.getElementById('discussion'))
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(!visible||busy)return
    let alive=true,timer,waiting=false
    const load=async()=>{
      clearTimeout(timer)
      if(!alive||waiting||document.hidden)return
      waiting=true
      const n=++seq.current
      try{
        const route=base+'board/'+lesson.id+'?view='+tab+(token.current?'&since='+token.current:'')
        const state=await request(route,null,'GET',user.id)
        if(alive&&n===seq.current){
          if(!state.unchanged){token.current=state.token;setData(state)}
          setOffline(false)
        }
      }catch(e){
        if(alive&&n===seq.current){
          setOffline(true)
          if([401,403].includes(e.status)){setData(null);token.current='';void store.refresh()}
        }
      }finally{
        waiting=false
        if(alive)timer=setTimeout(load,tab==='chat'?3000:9000)
      }
    }
    void load()
    document.addEventListener('visibilitychange',load)
    window.addEventListener('online',load)
    return ()=>{alive=false;clearTimeout(timer);document.removeEventListener('visibilitychange',load);window.removeEventListener('online',load)}
  },[lesson.id,tab,busy,refresh,visible])
  useEffect(()=>{
    if(tab==='chat'&&pinned.current&&end.current)end.current.scrollTop=end.current.scrollHeight
  },[tab,data?.chat.at(-1)?.id])
  const focus=()=>requestAnimationFrame(()=>input.current?.focus())
  function select(value){
    if(value===tab||busy)return
    ++seq.current
    token.current=''
    setData(null);selectTab(value);pinned.current=true;ask(null);report('');tell('')
  }
  async function submit(action,fields){
    if(busy)return
    report('');tell('')
    ++seq.current
    try{
      const value=await write(action,{lesson:lesson.id,...fields},tab)
      if(!value)return
      token.current=value.token
      setData(value);setOffline(false)
      if(action==='post'){
        setDrafts(old=>({...old,[slot]:''}))
        if(kind==='reply')setReply(null)
        if(kind==='chat'){pinned.current=true;focus()}
        tell(kind==='chat'?t('消息已发送','Message sent'):kind==='reply'?t('已回答问题','Answer posted'):t('问题已发布','Question posted'))
      }else if(action==='remove'){ask(null);tell(t('已撤回发言','Post withdrawn'))}
      else tell(value.liked?t('已为课程点赞','Course liked'):t('已取消点赞','Like removed'))
    }catch(e){
      report(e.status?e.message:t('未收到服务器确认，输入内容已保留。请检查连接后重试，相同操作只会保存一次。','The server hasn’t confirmed your post. Your draft is still here. Check your connection and retry. The same request will only be saved once.'))
    }
  }
  function send(e){
    e.preventDefault()
    if(busy||composing.current)return
    if(count>600){focus();return}
    if(!text.trim()){report(t('请填写','Please enter a ')+subjects[kind]+t('内容。','.'));focus();return}
    void submit('post',{kind,text,parent:kind==='reply'?reply.id:null})
  }
  function onKeyDown(e){
    // Enter also confirms a Chinese IME candidate. Some browsers use keyCode 229
    // on the confirming keydown even when isComposing has already turned false.
    if(e.key!=='Enter'||e.shiftKey||composing.current||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return
    if(e.repeat)e.preventDefault()
    else send(e)
  }
  function post(item){
    if(item.removed)return <p className="discussion-hint">{t('提问者已撤回问题','The author withdrew this question')}</p>
    return <div className="post">
      <Avatar profile={item}/>
      <div className="post-copy">
        <div className="post-line"><strong>{displayName(item)}</strong>{item.mine&&<span>{t('我','Me')}</span>}
          <time dateTime={new Date(item.created).toISOString()}>{clock.format(item.created)}</time></div>
        <p>{item.body}</p>
        <div className="post-tools">
          {item.kind==='question'&&<button type="button" disabled={busy} onClick={()=>{setReply(item);report('');tell('');focus()}}>{t('回答','Answer')}</button>}
          {item.mine&&(confirm===item.id?
            <><span>{t('撤回后无法恢复。','You can’t undo this.')}{item.kind==='question'&&item.replies?.length?t('已有回答会保留。',' Existing answers will remain.'):''}</span>
              <button type="button" disabled={busy} onClick={()=>submit('remove',{id:item.id})}>{t('确认撤回','Confirm withdrawal')}</button>
              <button type="button" disabled={busy} onClick={()=>ask(null)}>{t('取消','Cancel')}</button></>:
            <button type="button" disabled={busy} onClick={()=>ask(item.id)}>{t('撤回','Withdraw')}</button>)}
        </div>
      </div>
    </div>
  }
  const compose=data&&<form className="composer" onSubmit={send} noValidate>
    {kind==='reply'&&<div className="reply-target"><p>{t('回答 ','Replying to ')}{displayName(reply)}{t(' 的问题 · ',' · ')}{reply.body}</p>
      <button className="text-link" type="button" disabled={busy} onClick={()=>{setReply(null);report('');focus()}}>{t('取消回答','Cancel reply')}</button></div>}
    <label htmlFor="discussion-input" className="sr-only">{subjects[kind]}{t('（必填）',' (required)')}</label>
    <textarea id="discussion-input" ref={input} required value={text} rows={kind==='chat'?2:3}
      placeholder={hints[kind]} disabled={busy} aria-describedby="discussion-keys discussion-count" aria-invalid={count>600}
      onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
      onKeyDown={onKeyDown}
      onChange={e=>{setDrafts({...drafts,[slot]:e.target.value});report('');tell('')}}/>
    <div className="composer-foot"><a href={localPath('/account')} title={t('编辑学习资料','Edit profile')}><Avatar profile={data.profile}/><span>{displayName(data.profile)}</span></a>
      <span id="discussion-keys">{t('Enter 发送，Shift + Enter 换行','Enter to send, Shift + Enter for a new line')}</span>
      <span id="discussion-count">{count} / 600</span>
      <button className="button primary" disabled={busy||count>600}>{busy?t('提交中…','Submitting…'):labels[kind]}</button></div>
    {count>600&&<p role="alert">{subjects[kind]}{t('不能超过 600 个字，请缩短后重试。',' must be 600 characters or fewer. Shorten it and retry.')}</p>}
  </form>
  return <>
    <div className="discussion-heading"><h2>{t('本节讨论','Lesson discussion')}</h2>
      {data&&<button className="button course-like" type="button" aria-pressed={data.liked} disabled={busy} onClick={()=>submit('like',{liked:!data.liked})}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill={data.liked?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7">
          <path d="M12 20.6C10.3 19.2 3 14 3 8.6a4.9 4.9 0 0 1 9-2.7 4.9 4.9 0 0 1 9 2.7c0 5.4-7.3 10.6-9 12Z"/></svg>
        {data.liked?t('已点赞','Liked'):t('为课程点赞','Like this course')} <span>{data.likes}</span></button>}
    </div>
    <div className="discussion-tabs" role="group" aria-label={t('讨论类型','Discussion type')}>
      <button aria-pressed={tab==='question'} disabled={busy} onClick={()=>select('question')}>{t('问答','Q&A')}</button>
      <button aria-pressed={tab==='chat'} disabled={busy} onClick={()=>select('chat')}>{t('同课聊天','Chat')}</button>
    </div>
    {offline?<p role="alert">{t('讨论暂时无法更新。请检查网络后 ','Discussion updates are unavailable. Check your connection and ')}<button className="text-link" onClick={()=>renew(n=>n+1)}>{t('重试','Retry')}</button>{t('。','.')}</p>
      :!data&&<p className="discussion-hint" role="status">{t('正在读取讨论…','Loading discussion…')}</p>}
    {data&&tab==='chat'&&<div className="chat-stream" role="log" aria-label={t('本节聊天','Lesson chat')} tabIndex={0} ref={end}
      onScroll={e=>{const el=e.currentTarget;pinned.current=el.scrollHeight-el.scrollTop-el.clientHeight<60}}>
      {data.chat.length===0&&<p className="discussion-hint">{t('还没有聊天消息。说说你在这一节里发现了什么。','No messages yet. Share something you noticed in this lesson.')}</p>}
      {data.chat.map(item=><div key={item.id}>{post(item)}</div>)}
    </div>}
    {compose}
    {error&&<p role="alert">{error}</p>}
    <p className="discussion-status" role="status">{notice||t('仅登录学员可见，请勿发布联系方式等个人信息。','Only signed-in learners can see this. Please keep contact details and personal information private.')}</p>
    {data&&tab==='question'&&(data.questions.length===0?
      <p className="discussion-hint">{t('这一节还没有问题。遇到困惑时，可以在这里向同学提问。','No questions yet. Ask other learners about anything you’re stuck on.')}</p>:
      <div aria-label={t('问答列表','Questions')}>{data.questions.map(q=><div className="topic" key={q.id}>
        {post(q)}
        {q.replies.map(r=><div className="thread" key={r.id}>{post(r)}</div>)}
      </div>)}</div>)}
  </>
}
