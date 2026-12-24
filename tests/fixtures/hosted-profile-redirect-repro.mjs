// Focused zero-DB diagnostic: static303, fresh local CA and owned Chromium.
// This is not an application/OAuth/vendor proof or native browser trust claim.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import https from 'node:https'
import {randomBytes} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium,request as apiRequest} from 'playwright'
import {installVerifiedCdpTransport} from './hosted-profile-cdp.mjs'

const root=process.env.LH_REDIRECT_REPRO_ROOT
if(!root||resolve(root)!==root||lstatSync(root).isSymbolicLink()||readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8')!=='hosted-profile-synthetic-only-v1')throw Error('REDIRECT_REPRO_SCOPE_REFUSED')
const deadline=Date.now()+10000
while(!existsSync(join(root,'owned-job-ready'))&&Date.now()<deadline)await delay(20)
if(!existsSync(join(root,'owned-job-ready')))throw Error('REDIRECT_REPRO_JOB_NOT_READY')
const csp="default-src 'none'; script-src 'none'; style-src 'none'; frame-ancestors 'none'; base-uri 'none'",cookieName='__Host-LHRedirectProbe',cookieValue=randomBytes(24).toString('base64url')
const counts={start:0,finish:0,finishCookie:false},result={scope:'static303/freshCA/loopback/zeroDB',nativeControl:null,legacy:null,cdp:null,hypothesis:'UNTESTED',serverStopped:false,browserStopped:false},safeEnum=error=>String(error?.message||'').match(/net::(ERR_[A-Z_]+)/)?.[1]||'NO_SAFE_NETWORK_ENUM'
let server,browser,api,legacyContext,nativeContext,cdpContext,transport,phase='setup'
try{
 server=https.createServer({key:readFileSync(join(root,'server.key')),cert:readFileSync(join(root,'server.crt')),minVersion:'TLSv1.2'},(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',csp);res.setHeader('X-Content-Type-Options','nosniff')
  if(req.url==='/start'){
   counts.start++;res.setHeader('Set-Cookie',cookieName+'='+cookieValue+'; Path=/; Secure; HttpOnly; SameSite=Lax');res.writeHead(303,{Location:'/finish'});res.end();return
  }
  if(req.url==='/finish'){
   counts.finish++;counts.finishCookie=String(req.headers.cookie||'').split(';').map(x=>x.trim()).includes(cookieName+'='+cookieValue);res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Synthetic redirect</title><body>SYNTHETIC_REDIRECT_FINISH</body>');return
  }
  res.writeHead(404).end()
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
 const origin='https://127.0.0.1:'+server.address().port
 browser=await chromium.launch()
 phase='native-control'
 nativeContext=await browser.newContext({ignoreHTTPSErrors:false,serviceWorkers:'block'})
 const nativePage=await nativeContext.newPage();let nativeError
 try{await nativePage.goto(origin+'/start',{timeout:5000,waitUntil:'domcontentloaded'})}catch(error){nativeError=safeEnum(error)}
 result.nativeControl={networkError:nativeError||null,untrustedFreshCaRefused:nativeError==='ERR_CERT_AUTHORITY_INVALID'}
 await nativeContext.close();nativeContext=undefined
 phase='legacy-route'
 counts.start=0;counts.finish=0;counts.finishCookie=false
 api=await apiRequest.newContext({ignoreHTTPSErrors:false})
 legacyContext=await browser.newContext({ignoreHTTPSErrors:false,serviceWorkers:'block'})
 let routeCalls=0,routeErrorCount=0
 await legacyContext.route('**/*',async route=>{
  routeCalls++
  try{const response=await api.fetch(route.request(),{maxRedirects:0,timeout:5000});await route.fulfill({response})}
  catch{routeErrorCount++;await route.abort('failed').catch(()=>{})}
 })
 const legacyPage=await legacyContext.newPage();let legacyError,legacyStatus
 try{legacyStatus=(await legacyPage.goto(origin+'/start',{timeout:7000,waitUntil:'domcontentloaded'}))?.status()}catch(error){legacyError=safeEnum(error)}
 result.legacy={networkError:legacyError||null,status:legacyStatus||null,routeCallbacks:routeCalls,routeErrors:routeErrorCount,startRequests:counts.start,finishRequests:counts.finish,finishCookie:counts.finishCookie}
 result.hypothesis=legacyError==='ERR_CERT_AUTHORITY_INVALID'&&routeCalls===1&&counts.start===1&&counts.finish===0?'CONFIRMED_FIRST_HOP_ONLY':'NOT_REPRODUCED_AS_SPECIFIED'
 await legacyContext.close();legacyContext=undefined;await api.dispose();api=undefined
 phase='cdp-all-hops'
 counts.start=0;counts.finish=0;counts.finishCookie=false
 cdpContext=await browser.newContext({ignoreHTTPSErrors:false,serviceWorkers:'block'})
 const cdpPage=await cdpContext.newPage()
 transport=await installVerifiedCdpTransport({page:cdpPage,context:cdpContext,root,origin})
 const response=await cdpPage.goto(origin+'/start',{timeout:10000,waitUntil:'domcontentloaded'})
 const cookies=await cdpContext.cookies(origin),cookie=cookies.find(c=>c.name===cookieName)
 const cspPreserved=response?.headers()['content-security-policy']===csp,cookiePreserved=Boolean(cookie&&cookie.value===cookieValue&&cookie.secure&&cookie.httpOnly&&cookie.sameSite==='Lax'&&cookie.path==='/')
 assert.equal(response?.status(),200)
 assert.equal(await cdpPage.locator('body').textContent(),'SYNTHETIC_REDIRECT_FINISH')
 assert.equal(cspPreserved,true);assert.equal(cookiePreserved,true);assert.equal(counts.finishCookie,true)
 assert.equal(counts.start,1);assert.equal(counts.finish,1);assert.equal(transport.stats.transportErrors.length,0)
 result.cdp={status:'PASS',httpStatus:response.status(),requests:transport.stats.requests,fulfilled:transport.stats.fulfilled,blocked:transport.stats.blocked,transportErrorEnums:transport.stats.transportErrors,startRequests:counts.start,finishRequests:counts.finish,cspPreserved,cookiePreserved,serverSawCookie:counts.finishCookie}
 await cdpContext.close();cdpContext=undefined;await transport.close();transport=undefined
 result.status='COMPLETE'
}catch(error){result.status='REFUSED';result.failedPhase=phase;result.safeNetworkEnum=safeEnum(error);result.errorClass=error?.constructor?.name;process.exitCode=1}
finally{
 for(const context of [legacyContext,nativeContext,cdpContext])try{await context?.close()}catch{}
 try{await transport?.close()}catch{}
 try{await api?.dispose()}catch{}
 try{await browser?.close();result.browserStopped=true}catch{}
 if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));result.serverStopped=true}
 writeFileSync(join(root,'redirect-result.json'),JSON.stringify(result,null,2)+'\n',{flush:true})
 console.log(JSON.stringify(result))
}
