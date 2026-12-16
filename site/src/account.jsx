import {t,localPath} from './locale.mjs'
import {navigate} from './routes.mjs'
import React,{useState,useRef} from 'react'
import {Header,Footer,useLearning,useTitle,Copy,resources,learnLink,store,SyncStatus} from './ui'
import {progress} from './video.mjs'
import {Profile} from './social'
import {request} from './sync.mjs'

const titles={login:t('登录','Sign in'),register:t('创建学习账号','Create account'),reset:t('重设密码','Reset password'),'recover-code':t('更新恢复码','Replace recovery code')}
const text={
  login:t('登录中文站账号，继续上次的学习。','Sign in to this independent site to continue learning.'),
  register:t('使用邮箱作为登录名。请为中文站设置独立密码。','Use your email to sign in. Choose a unique password for this site.'),
  reset:t('用注册时保存的恢复码重设密码。重设后，其他设备需要重新登录。','Use the recovery code you saved at registration. Other devices will need to sign in again.'),
  'recover-code':t('输入当前密码获取新恢复码。旧恢复码会立即失效，学习记录保持不变。','Enter your current password for a new recovery code. The old code will stop working immediately. Your progress will stay intact.')
}
export default function Account({mode,from}) {
  const {user,rows,playback,ready,status}=useLearning()
  const [error,setError]=useState({})
  const [busy,setBusy]=useState(false)
  const [recovery,setRecovery]=useState('')
  const form=useRef(null)
  const title=recovery?t('保存恢复码','Save your recovery code'):mode?titles[mode]:t('我的学习','My learning')
  useTitle(title)
  const destination=/^\/(learn|course|home|catalog|faq|glossary|learning-paths)(\/[-a-z0-9]+){0,2}(\?view=(video|read|clip))?$/.test(from||'')?(from==='/home'?'/':from):'/account'
  const go=path=>localPath('/account/'+path)+(from?'?from='+encodeURIComponent(from):'')
  function report(field,message) {
    setError({field,message})
    requestAnimationFrame(()=>form.current?.elements.namedItem(field)?.focus())
  }
  async function submit(e) {
    e.preventDefault()
    if(busy)return
    const values=Object.fromEntries(new FormData(e.currentTarget))
    const email=(values.email||user?.email||'').trim()
    const {password,recoveryCode}=values
    if(!email)return report('email',t('请填写邮箱地址。','Enter your email address.'))
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return report('email',t('邮箱格式不正确，请填写完整地址，例如 name@example.com。','Enter a complete email address, such as name@example.com.'))
    if(mode==='reset'&&!recoveryCode?.trim())return report('recoveryCode',t('请输入注册时保存的恢复码。','Enter the recovery code you saved when you registered.'))
    if(!password?.trim())return report('password',t('请填写密码。','Enter your password.'))
    if((['register','reset'].includes(mode)&&password.length<10)||password.length>128)return report('password',t('密码长度须为 10 到 128 个字符。','Use 10 to 128 characters for your password.'))
    setBusy(true);setError({})
    try {
      const data=await request('/'+mode,{email,password,recoveryCode})
      form.current?.reset()
      if(data.recoveryCode)setRecovery(data.recoveryCode)
      await store.changeUser(data.user)
      if(!data.recoveryCode)navigate(destination)
    } catch(err) {
      report(err.field,err.status?err.message:t('未收到服务器确认。输入内容已保留，请检查网络并尝试登录。若已注册成功，可在“我的学习”更新恢复码。','The server hasn’t confirmed your request. Your entries are still here. Check your connection and try signing in. If registration succeeded, you can replace your recovery code in My learning.'))
    } finally {setBusy(false)}
  }
  async function logout(){
    setBusy(true)
    try {await request('/logout',{});await store.changeUser(null);navigate('/')}
    catch {report(null,t('未能确认退出，请检查网络后重试，暂时不要将设备交给他人。','We couldn’t confirm sign-out. Keep this device with you, check your connection and try again.'))}
    finally {setBusy(false)}
  }
  function field(name,label,type,ac) {
    const invalid=error.field===name
    return <><label htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} required autoComplete={ac} aria-invalid={invalid} aria-describedby={invalid?'field-error':undefined} autoCapitalize="none" spellCheck="false" />
      {invalid&&<p role="alert" id="field-error" className="field-error">{error.message}</p>}</>
  }
  const started=resources.map(course=>({course,...progress(course,rows,playback)})).filter(item=>item.recent).sort((a,b)=>b.updated-a.updated)
  const problem=error.message&&!error.field&&<p className="field-error" role="alert">{error.message}</p>
  const showForm=mode && (!user||mode==='recover-code')
  return <><Header hideLanguage={!!recovery||busy}/>
    {recovery ? <main className="account-page">
      <h1>{t('保存恢复码','Save your recovery code')}</h1><p>{t('忘记密码时需要这串恢复码。它只显示一次，请保存在你的密码管理器中。','You’ll need this code if you forget your password. It appears only once. Save it in your password manager.')}</p>
      <div className="recovery"><code>{recovery}</code> <Copy text={recovery} label={t('复制恢复码','Copy recovery code')}/></div>
      <a className="button primary" href={localPath(destination)} onClick={()=>setRecovery('')}>{t('已保存，继续学习','Saved, continue learning')}</a>
    </main> : !ready && !busy ? <main className="notice">{t('正在读取账号…','Loading account…')}</main> :
    !user&&(!mode||mode==='recover-code') ? <main className="notice"><h1>{t('我的学习','My learning')}</h1><p>{t('登录后查看进度和自测记录。','Sign in to see your progress and practice scores.')}</p><a className="button primary" href={go('login')}>{t('登录','Sign in')}</a></main> :
    showForm?<main className="account-page">
      <div className="account-intro"><h1>{titles[mode]}</h1><p>{text[mode]}</p></div>
      <form onSubmit={submit} ref={form} noValidate>
        {mode!=='recover-code'&&field('email',t('邮箱地址','Email address'),'email','username')}
        {mode==='reset'&&field('recoveryCode',t('恢复码','Recovery code'),'text','off')}
        {field('password',mode==='register'?t('密码（10 至 128 个字符）','Password (10–128 characters)'):mode==='reset'?t('新密码（10 至 128 个字符）','New password (10–128 characters)'):t('密码','Password'),'password',['register','reset'].includes(mode)?'new-password':'current-password')}
        {problem}
        <button className="button primary" disabled={busy}>{busy?t('正在提交…','Submitting…'):titles[mode]}</button>
      </form>
      <nav className="account-links">
        {mode==='login'?<><a href={go('register')}>{t('注册账号','Create account')}</a><a href={go('reset')}>{t('忘记密码','Forgot password?')}</a></>:<a href={mode==='recover-code'?localPath('/account'):go('login')}>{t('返回','Back to ')}{mode==='recover-code'?t('我的学习','My learning'):t('登录','Sign in')}</a>}
        <a href={localPath('/catalog')}>{t('浏览课程','Browse courses')}</a>
      </nav>
    </main> : <main className="my-courses">
      <h1>{t('我的学习','My learning')}</h1><div className="my-account"><span>{user.email}</span><SyncStatus/></div>
      <Profile key={user.id} user={user}/>
      {started.length?<><h2>{t('学习记录','Learning history')}</h2><p className="faint">{t('按最近学习时间排序。登录同一账号，可在其他设备上继续学习。','Most recent first. Sign in with the same account to continue on another device.')}</p>
        <ul>{started.map(({course:c,resume,count,total,point,view,label,listening})=>{
          const quiz=c.lessons.find(l=>l.kind==='quiz')
          const score=rows[quiz?.id]?.score
          return <li key={c.slug}><a href={learnLink(c,resume,view)}>
            <div><h3>{c.title}</h3><p>{c.kind==='article'?t('文章','Article'):view==='clip'?resume.title+t(' · 操作演示',' · Demo'):label}{point&&(listening?t(' · 听到 ',' · Listen from '):t(' · 看到 ',' · Resume at '))+point}{t(' · 已完成 ',' · Completed ')}{count} / {total}{score!=null?t(' · 自测最高 ',' · Best score ')+score+' / 5':''}</p></div>
            <span className="under">{point?listening?t('继续收听','Resume audio'):t('继续观看','Resume video'):count===total?t('回顾','Review'):t('继续学习','Continue learning')}</span>
          </a></li>
        })}</ul></>:<section className="empty-state"><h2>{t('还没有学习记录','No learning history yet')}</h2><p>{t('开始阅读、听讲解或看视频后，就能在这里继续学习。','When you start reading, listening or watching, come back here to continue.')}</p><a className="button primary" href={localPath('/catalog')}>{t('浏览全部课程','Browse all resources')}</a></section>}
      <div className="manage"><a className="under" href={localPath('/account/recover-code')}>{t('更新恢复码','Replace recovery code')}</a>
        <button className="text-link" disabled={busy||status==='pending'} onClick={logout}>{busy?t('正在退出…','Signing out…'):t('退出登录','Sign out')}</button></div>{problem}
    </main>}<Footer /></>
}
