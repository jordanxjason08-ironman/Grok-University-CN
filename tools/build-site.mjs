// Keep the HTML fallback, account shell and Vite assets in the same release.
import {build} from 'vite'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const dir=resolve(root,'dist')
await build({build:{outDir:dir}})
const entry=join(dir,'index.html')
const template=readFileSync(entry,'utf8')
const shell=template.replace('<head>','<head>\n    <meta name="robots" content="noindex,nofollow" data-private />')
  .replace(/\s*<meta name="description"[^>]*>/,'')
const enShell=shell.replace('<html lang="zh-CN">','<html lang="en">')
mkdirSync(join(dir,'en'),{recursive:true})
writeFileSync(join(dir,'en/account-shell.html'),enShell.replace('Grok 大学 · 中文课程','Account · Grok University'))
writeFileSync(join(dir,'account-shell.html'),shell.replace('Grok 大学 · 中文课程','学习账号 · Grok 中文课程'))
execFileSync(process.execPath,[join(root,'tools/seo/build.mjs'),dir],{cwd:root,stdio:'inherit',timeout:120000})
