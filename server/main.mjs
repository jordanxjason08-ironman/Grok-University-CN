import {createServer} from 'node:http'
import {statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {openApi} from './api.mjs'
import {openMedia,videoOrigin} from './media.mjs'
import {privateDelivery} from './delivery.mjs'
import {serveStatic} from './static.mjs'

const root = fileURLToPath(new URL('../dist/',import.meta.url))
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4189)
const publicOrigin=process.env.PUBLIC_ORIGIN||''
const unixProxy=process.env.COURSE_SOCKET_ACTIVATION==='1'
const production=unixProxy || process.env.NODE_ENV==='production'
if(production && (!publicOrigin.startsWith('https://') || new URL(publicOrigin).origin!==publicOrigin))
  throw new Error('正式站必须配置完整的 HTTPS PUBLIC_ORIGIN，不含路径和末尾斜线。')
if(unixProxy && (process.env.LISTEN_PID!==String(process.pid) || process.env.LISTEN_FDS!=='1'))
  throw new Error('未收到本服务专用的 systemd 套接字。')
const expectedHost=production?new URL(publicOrigin).host:null
if(!statSync(root+'index.html',{throwIfNoEntry:false})) throw new Error('请先执行 npm run build。')
const staticFiles=serveStatic(root,{unixProxy})
if(!['127.0.0.1','localhost','::1'].includes(host) && !process.env.PUBLIC_ORIGIN) throw new Error('非本机访问请配置 PUBLIC_ORIGIN。')
const api=openApi({publicOrigin,unixProxy})
const cdn=videoOrigin(process.env.COURSE_VIDEO_ORIGIN,publicOrigin)
const signatures=process.env.COURSE_VIDEO_SIGNATURES
const delivery=signatures?privateDelivery(cdn,signatures,{onState:ok=>{
  if(ok)console.log('课程视频已使用 OSS 临时签名')
  else console.warn('课程视频签名不可用，已回退到站内媒体库')
}}):null
const edge=videoOrigin(process.env.COURSE_CDN_ORIGIN,publicOrigin)
if(edge&&(!delivery||edge===cdn))throw Error('CDN 需要独立域名和私有 OSS 备用地址。')
const edgeDelivery=edge?privateDelivery(edge,process.env.COURSE_CDN_SIGNATURES,{edge:true,onState:ok=>{
  if(ok)console.log('课程视频已使用 CDN 限时签名')
  else console.warn('CDN 签名不可用，已尝试私有 OSS')
}}):null
const media=openMedia({cdn,delivery,edgeDelivery})
const mediaSources=["'self'",cdn,edge].filter(Boolean).join(' ')
const app=createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Cross-Origin-Opener-Policy','same-origin')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; media-src "+mediaSources+"; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  if(expectedHost && req.headers.host!==expectedHost){res.writeHead(421);res.end();return}
  if(req.url.startsWith('/media/')||req.url.startsWith('/api/'))res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(req.url.startsWith('/media/'))return media(req,res)
  if(req.url.startsWith('/api/'))return api.handle(req,res)
  return staticFiles(req,res)
})
app.requestTimeout=15000
app.headersTimeout=10000
if(unixProxy)app.listen({fd:3},()=>console.log('中文课程站已通过专用套接字启动'))
else app.listen(port,host,()=>console.log(`中文课程站已启动 http://${host}:${port}/`))
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close(()=>{api.close()}))
