import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
const root=fileURLToPath(new URL('.',import.meta.url))

export default defineConfig({
  root:root+'site',
  publicDir:root+'assets',
  define:{
    'import.meta.env.COURSE_STREAM_IDS':'[]',
    'import.meta.env.COURSE_MEDIA_BACKUP':'false',
    'import.meta.env.COURSE_CDN_BUILD':'false',
    'import.meta.env.COURSE_LOCAL_MEDIA':JSON.stringify(!!process.env.COURSE_MEDIA),
    'import.meta.env.COURSE_LOCAL_AUDIO':JSON.stringify(!!process.env.COURSE_AUDIO)
  },
  build:{outDir:root+'dist',emptyOutDir:true},
  server:{fs:{allow:[root+'site',root+'content/zh-CN',root+'content/en',root+'node_modules',root+'assets']}},
  plugins:[{
    name:'course-api',
    async configureServer(server){
      const {openApi}=await import('./server/api.mjs')
      const {openMedia}=await import('./server/media.mjs')
      const {languageFor}=await import('./server/locale.mjs')
      server.middlewares.use((req,res,next)=>{
        // Mirror bookmarked links on the development server before Vite's SPA fallback.
        if(!/^\/(?!\/)[a-z0-9/-]*(?:\?|$)/.test(req.url)||req.url.startsWith('/api/'))return next()
        const url=new URL(req.url,'http://localhost')
        const lang=url.searchParams.get('lang')
        if(!['zh','en','auto'].includes(lang))return next()
        const edition=lang==='auto'?languageFor(req):lang
        const path=url.pathname.replace(/^\/en(?=\/|$)/,'')||'/'
        if(path.startsWith('//'))return next()
        url.searchParams.delete('lang')
        res.writeHead(302,{'Cache-Control':'no-store',Location:(edition==='en'?'/en':'')+path+url.search})
        res.end()
      })
      const api=openApi()
      const media=openMedia()
      server.middlewares.use((req,res,next)=>req.url.startsWith('/media/')?media(req,res):next())
      server.middlewares.use((req,res,next)=>req.url.startsWith('/api/')?api.handle(req,res):next())
      server.httpServer?.once('close',()=>api.close())
    }
  }]
})
