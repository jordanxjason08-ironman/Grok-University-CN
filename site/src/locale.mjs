// The first HTML response already has the right language. No IP or country reaches the client.
const browser=typeof document!=='undefined'&&typeof location!=='undefined'
const valid=value=>value==='zh'||value==='en'?value:null
function preference(){
  try{return valid(/(?:^|;\s*)grok_language=(en|zh)(?:;|$)/.exec(document.cookie)?.[1])}
  catch{return null}
}
export const linkLanguage=browser?valid(new URLSearchParams(location.search).get('lang')):null
export const choice=linkLanguage||(browser&&preference())||'auto'
export const language=choice!=='auto'?choice:browser&&document.documentElement.lang==='en'?'en':'zh'
export const english=language==='en'
export const t=(zh,en)=>english?en:zh
if(browser)document.documentElement.lang=english?'en':'zh-CN'

export function chooseLanguage(next){
  if(next!=='auto'&&!valid(next))return
  const url=new URL(location.href)
  url.searchParams.delete('lang')
  const value=next==='auto'?'':next
  try{
    document.cookie='grok_language='+value+'; Path=/; SameSite=Lax; Max-Age='+(value?31536000:0)+
      (url.protocol==='https:'?'; Secure':'')
  }catch{}
  // Browsers with cookies disabled can still use a language-specific link.
  if(value&&preference()!==value)url.searchParams.set('lang',value)
  document.querySelectorAll('audio,video').forEach(el=>el.pause())
  location.replace(url.href)
}
