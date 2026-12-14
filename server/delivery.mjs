// No cloud credential or network access in the web service. The independent signer
// provides only short-lived, method-specific query strings for immutable MP4 and MP3 keys.
import {constants} from 'node:fs'
import {open} from 'node:fs/promises'

const maxAge=5400
const margin=90
const fields=['signature-version','credential','date','expires','security-token','signature'].map(k=>'x-oss-'+k)

function validQuery(raw,issued,until) {
  if(typeof raw!=='string' || raw.length>3400 || !/^[A-Za-z0-9%_.=&~-]+$/.test(raw))return false
  const params=new URLSearchParams(raw)
  if(params.size!==fields.length||fields.some(k=>!params.get(k))||
     params.get('x-oss-signature-version')!=='OSS4-HMAC-SHA256'||
     !/^[a-f0-9]{64}$/.test(params.get('x-oss-signature')))return false
  const date=params.get('x-oss-date'),ttl=Number(params.get('x-oss-expires'))
  if(!/^\d{8}T\d{6}Z$/.test(date)||!Number.isInteger(ttl)||ttl<=margin||ttl>maxAge)return false
  const start=Date.parse(date.replace(/^(....)(..)(..)T(..)(..)(..)Z$/,'$1-$2-$3T$4:$5:$6Z'))/1000
  return Math.abs(start-issued)<30&&Math.abs(start+ttl-until)<30
}

function validCdnQuery(raw,issued,until) {
  // Alibaba Cloud URL signing type A, with a random nonce and no visitor identifier.
  const match=typeof raw==='string'&&/^auth_key=(\d{10})-[0-9a-f]{32}-0-[0-9a-f]{32}$/.exec(raw)
  return !!match&&Number(match[1])===issued&&until-issued===maxAge
}

export function privateDelivery(origin,path,{now=Date.now,onState=()=>{},edge=false}={}) {
  if(!origin||!path)throw Error('私有视频分发需要 HTTPS 域名和签名文件。')
  const valid=edge?validCdnQuery:validQuery
  let table,refreshAt=0,refreshing,status
  function state(ok) {
    if(status!==ok){status=ok;onState(ok)}
  }
  async function read(t) {
    let file
    try {
      file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
      const st=await file.stat()
      if(!st.isFile() || st.mode&0o027 || st.size>1024*1024)return null
      const links=JSON.parse(await file.readFile('utf8'))
      const {issued,until,queries}=links
      if(links.origin!==origin || !Number.isSafeInteger(issued) || !Number.isSafeInteger(until) ||
         issued>t+30 || until-issued>maxAge || until<=t+margin || !queries || typeof queries!=='object')return null
      return links
    }catch{return null}
    finally{await file?.close().catch(()=>{})}
  }
  return async function target(key,method) {
    const t=Math.floor(now()/1000)
    if(t>=refreshAt){
      refreshing??=read(t).then(next=>{
        table=next
        refreshAt=t+(table?15:3)
      }).finally(()=>{refreshing=null})
      await refreshing
    }
    const q=table?.queries[key]?.[method]
    if(!table||table.until<=t+margin||!valid(q,table.issued,table.until)){
      state(false)
      return null
    }
    state(true)
    return origin+key+'?'+q
  }
}
