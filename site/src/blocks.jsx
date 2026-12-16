import {t,localPath} from './locale.mjs'
import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {routeFrom} from './routes.mjs'
import {Copy,Icon} from './ui'

export const words = nodes => nodes.map(n=>typeof n==='string'?n:n[0]==='br'?'\n':words(n[2])).join('')
export function headings(nodes,list=new Map()) {
  for(const node of nodes) {
    if(typeof node==='string')continue
    if(node[0]==='h2'||node[0]==='h3')list.set(node,{id:'section-'+list.size,title:words(node[2]),level:node[0]})
    headings(node[2],list)
  }
  return list
}
function Illustration({src,alt,width,height,labels}){
  const modal=useRef(null)
  const [open,setOpen]=useState(false)
  useEffect(()=>{if(open)modal.current?.showModal()},[open])
  const [translated,setTranslated]=useState(true)
  const [zoom,setZoom]=useState(false)
  const hasText=labels.length>0
  const view=()=>{
    setZoom(false)
    setTranslated(hasText)
    setOpen(true)
  }
  return <span className="illustration" style={{maxWidth:Math.max(320,Math.min(width, height>1.15*width?400:980))}}>
    <button type="button" className="enlarge" aria-label={t('放大配图：','Enlarge image: ')+alt} onClick={view}>
      <img src={src} width={width} height={height} alt={alt} loading="lazy" />
      <span>{hasText?t('放大 · 中文对照','Enlarge · Translation'):t('放大查看','Enlarge image')}</span>
    </button>
    {open&&createPortal(<dialog ref={modal} onClose={()=>setOpen(false)} className="image-dialog" aria-label={t('查看课程配图','Lesson illustration')} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
      <span className="dialog-bar">
        {hasText&&<button className="text-link" onClick={()=>setTranslated(!translated)}>{translated?t('查看原图','View original'):t('中文对照','Chinese translation')}</button>}
        <button className="text-link" onClick={()=>setZoom(!zoom)}>{zoom?t('适应窗口','Fit to window'):t('放大','Zoom in')}</button>
        <button className="button" onClick={()=>modal.current.close()}>{t('关闭','Close')}</button>
      </span>
      <span className="dialog-scroll">
        <span className="translation-plane" style={{width:zoom?Math.max(970,width)+'px':'100%',maxWidth:zoom?'none':Math.max(520,width)+'px'}}>
          <img src={src} width={width} height={height} alt={alt} loading="lazy" />
          {translated&&labels.map(([x,y,w,h,text],i)=><span key={i} className="overlay-text" style={{
            left:x/10+'%',top:y/10+'%',width:Math.min(w+9,1000-x)/10+'%',height:(h+2)/10+'%',
            fontSize:Math.min(0.086*h*height/width,0.098*w/Math.max(1,Array.from(text).reduce((n,c)=>n+(/[\x00-\x7F]/.test(c)?.56:1),0)))+'cqw'
          }}>{text}</span>)}
        </span>
        {translated&&hasText&&<span className="transcript"><strong>{t('图中文字参考译文','Image text in Chinese')}</strong>{labels.map(([, , , ,text],i)=><span key={i}>{text}</span>)}</span>}
      </span>
    </dialog>,document.body)}
  </span>
}
function Demo({meta,children:parts}) {
  const user=parts.find(n=>n[0]==='gb-user')?.[2]||[]
  const agent=parts.find(n=>n[0]==='gb-agent')?.[2]||[]
  const files=parts.filter(n=>n[0]==='gb-file')
  const [state,setState]=useState('ready')
  useEffect(()=>{
    if(state!=='sent')return
    const timer=setTimeout(()=>setState('answered'),matchMedia('(prefers-reduced-motion: reduce)').matches?0:480)
    return ()=>clearTimeout(timer)
  },[state])
  return <section className="prompt-demo" aria-label={meta.title}>
    <header><strong>{meta.title}</strong><small>{t('Grok Build 演示','Grok Build demo')}</small></header>
    <div className="user-message"><Blocks nodes={user}/></div>
    <div className="prompt-actions">
      <span>{({Ask:t('提问','Ask'),Plan:t('规划','Plan'),Debug:t('调试','Debug'),Agent:t('智能体','Agent')})[meta.mode]||t('智能体','Agent')} · {meta.model==='Auto'||!meta.model?t('自动选择','Auto'):meta.model}</span>
      <Copy text={words(user)} label={t('复制提示词','Copy prompt')}/>
      <button className={'button '+(state==='ready'?'primary':'')} disabled={state==='sent'} onClick={()=>setState(state==='answered'?'ready':'sent')}>
        {state==='answered'?t('重播','Replay'):state==='sent'?t('演示中…','Running demo…'):t('发送','Send')}<Icon name={state==='answered'?'sync':'right'} />
      </button>
    </div>
    <div aria-live="polite">{state==='answered'&&<div className="agent-reply">
      <strong>{t('智能体回复','Agent response')}</strong>
      <div><Blocks nodes={agent} /></div>
      {files.map(([,info],i)=><div className="file-change" key={i}><code>{info.name}</code>{info.added!=null&&<span>+{info.added} −{info.removed||0}</span>}</div>)}
      <Copy text={words(agent)} label={t('复制回复','Copy response')} />
    </div>}</div>
  </section>
}

const allowed = new Set('div h2 h3 h4 p strong section ol li ul figure figcaption table thead tbody tr td th a blockquote em span footer svg title desc rect circle text code br'.split(' '))
export function Blocks({nodes,outline,clip}){
  return nodes.map((node,i)=>{
    if(typeof node==='string')return node
    const [tag,props,children]=node
    if(tag==='img')return <Illustration key={i} {...props}/>
    if(tag==='clip')return <React.Fragment key={i}>{clip}</React.Fragment>
    if(tag==='gb-prompt-demo')return <Demo key={i} meta={props}>{children}</Demo>
    if(tag==='gb-file-ref')return <code className="file-ref" key={i}>{words(children)}</code>
    if(tag==='pre')return <div className="code-example" key={i}>
      <div className="code-title">{t('代码示例 ','Code example ')}<Copy text={words(children)} label={t('复制原文','Copy code')}/></div>
      <pre><code>{words(children)}</code></pre>
      {props.translation&&<details><summary>{t('查看中文说明','Chinese explanation')}</summary><pre>{props.translation}</pre></details>}
    </div>
    if(!allowed.has(tag))throw new Error('Unsupported content element')
    const body=<Blocks nodes={children} outline={outline} clip={clip}/>
    if(tag==='table')return <div key={i} className="table-scroll" role="region" tabIndex={0} aria-label={t('表格，可横向滚动','Table, scroll horizontally')}><table>{body}</table></div>
    if(tag==='br')return <br key={i}/>
    const attrs={...props}
    if(tag==='a'&&props.href.startsWith('#/course/'))attrs.href=localPath(routeFrom(new URL(props.href,location.origin)))
    if(tag==='a' && props.href.startsWith('https://'))Object.assign(attrs,{target:'_blank',rel:'noreferrer'})
    if(outline?.has(node))attrs.id=outline.get(node).id
    if(tag==='svg')attrs.role='img'
    return React.createElement(tag,{...attrs,key:i},['title','desc','text','code'].includes(tag)?words(children):body)
  })
}
