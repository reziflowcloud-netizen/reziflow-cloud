// Synthetic verified transport: Chromium forms execute, Node verifies every TLS hop.
// This does not attest native Chromium certificate trust or a real hosted path.
import https from 'node:https'
import {readFileSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
export async function installVerifiedCdpTransport({page,context,root,origin,callback,onCallback,onRequest,onBlocked}){
  const allowed=new URL(origin),receiver=callback?new URL(callback):null
  if(!root||resolve(root)!==root||lstatSync(root).isSymbolicLink()||readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8')!=='hosted-profile-synthetic-only-v1'||allowed.protocol!=='https:'||allowed.hostname!=='127.0.0.1'||Number(allowed.port)<=1024||receiver&&(receiver.protocol!=='https:'||receiver.hostname!=='127.0.0.1'||Number(receiver.port)<=1024||receiver.pathname!=='/callback'))throw Error('TEST_CDP_SCOPE_REFUSED')
  const ca=readFileSync(join(root,'ca.crt')),session=await context.newCDPSession(page),pending=new Map(),stats={requests:0,fulfilled:0,blocked:0,callbacks:0,transportErrors:[]};let closed=false
  const fail=id=>session.send('Fetch.failRequest',{requestId:id,errorReason:'BlockedByClient'}).catch(()=>{})
  async function fulfill(id,{status=200,headers=[],body=Buffer.alloc(0)}){
    await session.send('Fetch.fulfillRequest',{requestId:id,responseCode:status,responseHeaders:headers,body:Buffer.isBuffer(body)?body.toString('base64'):Buffer.from(body).toString('base64')});stats.fulfilled++
  }
  async function handle(event,entry){
    const {requestId,request}=event,url=new URL(request.url);stats.requests++
    if(closed)return fail(requestId)
    if(receiver&&onCallback&&url.origin===receiver.origin&&url.pathname===receiver.pathname&&!url.username&&!url.password){
      stats.callbacks++
      return onCallback({fulfill:async({status=200,contentType='text/html',body=''})=>fulfill(requestId,{status,headers:[{name:'Content-Type',value:contentType},{name:'Content-Length',value:String(Buffer.byteLength(body))}],body})},url)
    }
    if(url.origin!==origin||url.username||url.password||url.hash){stats.blocked++;onBlocked?.();return fail(requestId)}
    onRequest?.(request)
    const headers={}
    for(const [name,value] of Object.entries(request.headers))if(!name.startsWith(':')&&!['host','cookie','content-length','connection','transfer-encoding'].includes(name.toLowerCase()))headers[name]=String(value)
    // Use the browser's real cookie jar; retain HttpOnly, path and secure matching.
    const cookies=await context.cookies(url.href)
    if(cookies.length)headers.Cookie=cookies.map(c=>c.name+'='+c.value).join('; ')
    let body=request.postData
    if(body===undefined&&request.hasPostData&&event.networkId)body=(await session.send('Network.getRequestPostData',{requestId:event.networkId})).postData
    const bytes=body===undefined?undefined:Buffer.from(body,'utf8')
    if(bytes)headers['Content-Length']=String(bytes.length)
    const response=await new Promise((resolve,reject)=>{
      const client=https.request(url,{method:request.method,headers,ca,rejectUnauthorized:true},answer=>{
        const parts=[];let size=0
        answer.on('data',part=>{size+=part.length;if(size>16*1024*1024)client.destroy(Error('TEST_CDP_RESPONSE_LIMIT'));else parts.push(part)})
        answer.on('error',reject)
        answer.on('end',()=>{
          const payload=Buffer.concat(parts),fields=[]
          for(let i=0;i<answer.rawHeaders.length;i+=2){const name=answer.rawHeaders[i],value=answer.rawHeaders[i+1];if(!['connection','transfer-encoding','keep-alive','trailer','te','upgrade','proxy-authenticate','proxy-authorization','content-length'].includes(name.toLowerCase()))fields.push({name,value})}
          // Node removes hop framing, but retains raw content-encoded bytes.
          // Security headers, Location and every Set-Cookie remain verbatim.
          if(request.method!=='HEAD'&&answer.statusCode!==304)fields.push({name:'Content-Length',value:String(payload.length)})
          resolve({status:answer.statusCode,headers:fields,body:payload})
        })
      })
      entry.client=client
      const timer=setTimeout(()=>client.destroy(Error('TEST_CDP_TLS_DEADLINE')),15000);timer.unref()
      client.on('close',()=>clearTimeout(timer));client.on('error',reject)
      if(bytes)client.write(bytes);client.end()
    })
    return fulfill(requestId,response)
  }
  session.on('Fetch.requestPaused',event=>{
    const entry={client:null,task:null};pending.set(event.requestId,entry)
    entry.task=handle(event,entry).catch(async error=>{const code=typeof error?.code==='string'&&/^ERR_[A-Z_]+$/.test(error.code)?error.code:'TEST_TRANSPORT_REFUSED';stats.transportErrors.push(code);await fail(event.requestId)}).finally(()=>pending.delete(event.requestId))
  })
  await session.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]})
  return {stats,async close(){
    if(closed)return;closed=true
    for(const [id,entry] of pending){entry.client?.destroy(Error('TEST_CDP_CLOSED'));await fail(id)}
    await Promise.race([Promise.allSettled([...pending.values()].map(e=>e.task)),new Promise(resolve=>{const timer=setTimeout(resolve,2000);timer.unref()})])
    await session.send('Fetch.disable').catch(()=>{});await session.detach().catch(()=>{})
  }}
}
