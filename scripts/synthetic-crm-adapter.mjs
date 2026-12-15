import { readFileSync } from 'node:fs'
import { resolve,dirname,posix } from 'node:path'
import { createRequire } from 'node:module'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import { NextRequest } from 'next/server.js'
import ts from 'typescript'

const require=createRequire(import.meta.url),root=resolve(import.meta.dirname,'..')
// Test-only adapter executes the actual CRM handlers, password hashing checks,
// session signing/verification and DB lookups. Next's network server is absent.
export function syntheticCrmAdapter({db,store,analytics,issuer}){
  const context=new AsyncLocalStorage(),cache=new Map()
  function load(path){
    const key=posix.normalize(path).replace(/\.ts$/,'')
    if(key==='src/lib/prisma')return {prisma:db}
    if(key==='src/lib/mcp/runtime')return {mcpRuntime:async()=>({store,analytics})}
    if(key==='next/headers')return {cookies:()=>({get:name=>({value:context.getStore().cookies[name]}),set:(name,value,options)=>context.getStore().setCookies.push({name,value,options}),delete:name=>context.getStore().setCookies.push({name,value:'',options:{maxAge:0}})})}
    if(key.endsWith('.mjs'))return require(resolve(root,key))
    if(cache.has(key))return cache.get(key)
    const exports={};cache.set(key,exports)
    const {outputText}=ts.transpileModule(readFileSync(resolve(root,key+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}})
    new Function('require','exports',outputText)(id=>id==='next/headers'?load(id):id.startsWith('@/')?load('src/'+id.slice(2)):id.startsWith('.')?load(posix.join(dirname(key).replaceAll('\\','/'),id)):require(id),exports)
    return exports
  }
  async function handle(req,res,body){
    const pathname=new URL(req.url,issuer).pathname
    const routes={'/api/auth/login':'src/app/api/auth/login/route','/api/auth/me':'src/app/api/auth/me/route','/api/auth/logout':'src/app/api/auth/logout/route','/api/mcp-connections':'src/app/api/mcp-connections/route'}
    if(!routes[pathname])return false
    const cookies=Object.fromEntries(String(req.headers.cookie||'').split(';').map(c=>c.trim().split(/=(.*)/s).slice(0,2)).filter(pair=>pair.length===2)),state={cookies,setCookies:[]}
    await context.run(state,async()=>{
      const request=new NextRequest(issuer+req.url,{method:req.method,headers:req.headers,...(body===undefined?{}:{body})})
      const response=await load(routes[pathname])[req.method](request)
      const headers=Object.fromEntries(response.headers.entries())
      if(state.setCookies.length)headers['set-cookie']=state.setCookies.map(({name,value,options})=>{
        // All actual CRM cookie attributes remain represented. HTTPS pilot
        // additionally pins host-only Path=/ and Secure even for deletion.
        return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax${options?.maxAge!==undefined?'; Max-Age='+options.maxAge:''}${options?.expires?'; Expires='+new Date(options.expires).toUTCString():''}`
      })
      res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()))
    })
    return true
  }
  function page(req,res){
    const path=new URL(req.url,issuer).pathname
    if(!['/login','/settings/ai-connections'].includes(path))return false
    const nonce=randomBytes(24).toString('base64url')
    res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`)
    res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff')
    const content=path==='/login'?`<h1>LegalHub synthetic CRM login</h1><p>Artificial data only. Real CRM password login handler.</p><form id="login"><label>Email <input id="email" type="email" autocomplete="username" required></label><label>Password <input id="password" type="password" autocomplete="current-password" required></label><button>Sign in</button></form><p id="status" role="alert"></p><script nonce="${nonce}">document.getElementById('login').onsubmit=async e=>{e.preventDefault();const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value,password:document.getElementById('password').value})});if(!response.ok){document.getElementById('status').textContent='Sign-in failed';return}const next=new URLSearchParams(location.search).get('next');location.assign(/^\\/consent\\/[A-Za-z0-9_-]{20,128}$/.test(next||'')?next:'/settings/ai-connections')};</script>`:`<h1>LegalHub synthetic connections</h1><p>Artificial organization. Read-only Analytics; no model API calls.</p><p id="identity"></p><p id="status"></p><button id="logout">Sign out of synthetic CRM</button><button id="enable">Enable this synthetic organization</button><button id="disable">Disable and revoke organization connections</button><ul id="connections"></ul><script nonce="${nonce}">async function change(body){const r=await fetch('/api/mcp-connections',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok){document.getElementById('status').textContent='Request refused';return}await refresh()}async function refresh(){const me=await fetch('/api/auth/me');if(me.ok){const identity=await me.json();document.getElementById('identity').textContent=identity.user?.email||identity.email||'Synthetic account'}const r=await fetch('/api/mcp-connections');if(r.status===403){location.assign('/login');return}if(!r.ok){document.getElementById('status').textContent='Unavailable';return}const data=await r.json();document.getElementById('status').textContent=data.enabled?'Organization enabled':'Organization disabled';const list=document.getElementById('connections');list.replaceChildren();for(const c of data.connections){const li=document.createElement('li');li.textContent=c.client+(c.revoked?' (revoked)':' ');if(!c.revoked){const b=document.createElement('button');b.textContent='Revoke';b.onclick=()=>change({action:'revoke',id:c.id});li.appendChild(b)}list.appendChild(li)}}document.getElementById('logout').onclick=async()=>{await fetch('/api/auth/logout',{method:'POST'});location.assign('/login')};document.getElementById('enable').onclick=()=>change({action:'configure',enabled:true});document.getElementById('disable').onclick=()=>change({action:'configure',enabled:false});refresh();</script>`
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>LegalHub synthetic pilot</title><style nonce="${nonce}">body{font:16px system-ui;max-width:760px;margin:40px auto;padding:16px}label{display:block;margin:16px 0}input,button{padding:10px;margin:6px}p{line-height:1.5}</style>${content}`)
    return true
  }
  return {handle,page}
}
