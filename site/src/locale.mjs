// A shared URL always opens the same edition, including in a new tab or without cookies.
const browser=typeof document!=='undefined'&&typeof location!=='undefined'
export const basePath=path=>path.replace(/^\/en(?=\/|$)/,'')||'/'
export const language=browser&&/^\/en(?:\/|$)/.test(location.pathname)?'en':'zh'
export const english=language==='en'
export const t=(zh,en)=>english?en:zh
export const localPath=(path,lang=language)=>lang==='en'?'/en'+path:path
if(browser)document.documentElement.lang=english?'en':'zh-CN'

export function chooseLanguage(next){
  if(!['auto','zh','en'].includes(next))return
  const url=new URL(location.href)
  url.pathname=localPath(basePath(url.pathname),next)
  url.searchParams.delete('lang')
  if(next==='auto')url.searchParams.set('lang','auto')
  document.querySelectorAll('audio,video').forEach(el=>el.pause())
  location.replace(url.href)
}
