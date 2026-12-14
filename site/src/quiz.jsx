import {t} from './locale.mjs'
import React,{useState,useRef} from 'react'
import quizZh from '../../content/zh-CN/quizzes.json'
import quizEn from '../../content/en/quizzes.json'
import {store,useLearning,loginLink} from './ui'
export default function Quiz({course,lesson}) {
  const {user,rows}=useLearning()
  const list=t(quizZh,quizEn)[course.slug]
  const [answers,setAnswers]=useState([])
  const [done,setDone]=useState(false)
  const [missing,setMissing]=useState(-1)
  const summary=useRef(null)
  const right=list.filter((q,i)=>q[2]===answers[i]).length
  const best=rows[lesson.id]?.score
  function submit(e) {
    e.preventDefault()
    if(done)return
    const empty=list.findIndex((_,i)=>answers[i]==null)
    if(empty!==-1){
      setMissing(empty)
      e.currentTarget.querySelector('[name=q'+empty+']').focus()
      return
    }
    setDone(true)
    if(user)store.save(lesson.id,{answers,position:1},user.id)
    requestAnimationFrame(()=>summary.current?.focus())
  }
  return <form className="quiz" onSubmit={submit}>
    <p className="reading-note">{t('以下 ','We wrote these ')}{list.length}{t(' 道单选题由本站根据公开课程编写，提交后可查看解析。原站测验需学员权限，本站成绩不计入原站认证。',' single-choice questions using the public lessons. Submit to see explanations. The original quiz requires learner access. This score does not count toward official credentials.')}</p>
    {best!=null && <p>{t('历史最高成绩　','Best score　')}{best} / {list.length}</p>}
    {done && <h2 ref={summary} tabIndex="-1">{t('本次答对 ','You got ')}{right} / {list.length}{t(' 题',' correct')}</h2>}
    {list.map(([question,opts,correct,why],i)=>
      <fieldset key={i}>
        <legend>{i+1}. {question}</legend>
        {opts.map((choice,j)=><label key={j} data-answer={done&&correct===j?'right':undefined}>
          <input type="radio" value={j} name={'q'+i} checked={answers[i]===j} disabled={done} onChange={()=>{
            const next=[...answers];next[i]=j;setAnswers(next)
            if(i===missing)setMissing(-1)
          }} />{choice}{done&&correct===j&&<small>{t('正确答案','Correct answer')}</small>}
        </label>)}
        {missing===i&&<p className="field-error" role="alert">{t('第 ','Question ')}{i+1}{t(' 题还没有作答，请选择一个答案。',' still needs an answer. Choose one option.')}</p>}
        {done&&<p className="explain"><strong>{answers[i]===correct?t('回答正确。','Correct. '):t('回答有误。','Incorrect. ')}</strong>{why}</p>}
      </fieldset>)}
    {!user&&<p><a href={loginLink()} className="under">{t('登录','Sign in')}</a>{t('后提交可保存最高成绩。',' before submitting to save your best score.')}</p>}
    {done?<button type="button" key="reset" className="button" onClick={()=>{setAnswers([]);setDone(false);window.scrollTo(0,0)}}>{t('再做一次','Try again')}</button>
      :<button type="submit" key="submit" className="button primary">{t('提交自测','Submit quiz')}</button>}
  </form>
}
