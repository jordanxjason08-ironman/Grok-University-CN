import {isIP} from 'node:net'
import {IP2Region} from 'ip2region/node'

// Locale selection never writes a visit, stores an address or calls an external API.
const readers=new Map()
process.once('exit',()=>{for(const reader of readers.values())reader.close()})
export function regionFor(address){
  const ip=address?.replace?.(/^::ffff:(?=\d+\.)/i,'')
  const family=isIP(ip)
  if(!family)return null
  try{
    if(!readers.has(family))readers.set(family,new IP2Region({families:[family]}))
    return readers.get(family).lookup(ip)
  }catch{return null}
}

function preferredLanguage(value=''){
  let weight=0, selected='zh'
  for(const field of value.split(',')){
    const match=/^(zh|en)(?:-[a-z\d-]+)?(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i.exec(field.trim())
    if(!match)continue
    const q=Number(match[2]??1)
    if(q>weight){weight=q;selected=match[1].toLowerCase()}
  }
  return selected
}

export function languageFor(req,query,unixProxy=false){
  // Only this site's Nginx can reach the protected activation socket. TCP clients
  // cannot override an address by supplying their own forwarding headers.
  if(query==='en'||query==='zh')return query
  const cookie=/(?:^|;\s*)grok_language=(en|zh)(?:;|$)/.exec(req.headers.cookie||'')
  if(cookie)return cookie[1]
  const remote=req.socket.remoteAddress
  const address=unixProxy&&!remote?req.headers['x-real-ip']:remote
  if(!unixProxy&&['127.0.0.1','::ffff:127.0.0.1','::1'].includes(address))return 'zh'
  const code=regionFor(address)?.country?.code
  if(!code||!/^[A-Z]{2}$/.test(code)||code==='ZZ')return preferredLanguage(req.headers['accept-language'])
  return ['CN','HK','MO','TW'].includes(code)?'zh':'en'
}
