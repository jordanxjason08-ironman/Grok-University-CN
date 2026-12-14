// Prepare public text assets during the local release build, never in an API request.
import {brotliCompressSync,brotliDecompressSync,constants,gzipSync,gunzipSync} from 'node:zlib'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join,extname,relative} from 'node:path'

export function compressStatic(release){
  const source=join(release,'dist'),target=join(release,'encoded')
  const index=Object.create(null)
  mkdirSync(target)
  let raw=0,br=0,gzip=0
  for(const file of readdirSync(source,{withFileTypes:true,recursive:true})){
    if(file.isDirectory())continue
    if(!file.isFile())throw Error('Invalid static asset type')
    const name=relative(source,join(file.parentPath,file.name))
    const bytes=readFileSync(join(source,name))
    const sha=createHash('sha256').update(bytes).digest('hex')
    const entry=index[name]={sha}
    if(!['.js','.css','.html','.svg','.xml','.txt'].includes(extname(name))||bytes.length<512)continue
    const b=brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:10}})
    const g=gzipSync(bytes,{level:9})
    if(b.length>=bytes.length||g.length>=bytes.length)continue
    if(!brotliDecompressSync(b).equals(bytes)||!gunzipSync(g).equals(bytes))throw Error('Compression mismatch')
    writeFileSync(join(target,sha+'.br'),b)
    writeFileSync(join(target,sha+'.gzip'),g)
    entry.compressed=true
    raw+=bytes.length;br+=b.length;gzip+=g.length
  }
  writeFileSync(join(target,'index.json'),JSON.stringify(index))
  return {raw,br,gzip}
}
if(import.meta.main)console.log('Static bytes',compressStatic(process.argv[2]))
