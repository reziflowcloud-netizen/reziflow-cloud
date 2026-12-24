import {createPrivateKey,createPublicKey} from 'node:crypto'
import {verifyToken} from '../src/lib/authToken.ts'
import {withPilotEligibility} from '../src/lib/mcp/pilotEligibility.ts'
import {distinctKeys,scopeOf,trusted,sessionRequest,sessionResponse,read,seal,digest,nonce,deny} from './protocol.mjs'

// Mounted on the CRM origin behind its normal login. No password endpoint here.
export function crmHandler(_unused,input){
  if(input?.config?.enabled!==true)return (_,res)=>{res.writeHead(404);res.end()}
  const c=structuredClone(input.config),scope=scopeOf(c)
  if(c.pilot!=='TestRezidents')deny()
  const signing=createPrivateKey(input.signing),authority=createPublicKey(input.authority)
  distinctKeys(signing,authority)
  const audience=c.authorityOrigin+'/session'
  async function confirm(actor,uid,client,phase){
    const claim=sessionRequest.parse({scope,nonce:nonce(),time:Date.now(),client,phase,binding:digest(uid),
      version:actor.sessionVersion,actor:actor.id,organization:actor.organizationId,audience})
    const response=await fetch(audience,{method:'POST',credentials:'omit',redirect:'error',
      body:seal(claim,signing),signal:AbortSignal.timeout(2400)})
    if(!response.ok||!response.body)deny()
    let packet=''
    for await(const part of response.body){packet+=Buffer.from(part).toString();if(packet.length>4096)deny()}
    const result=read(packet,authority,sessionResponse)
    if(result.challenge!==digest(claim)||result.pair.length!==(phase==='approve'?2:0)||
      Date.now()-claim.time>3000)deny()
    return result.pair
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' "+new URL(c.issuer).origin)
    try{
      if(!trusted(req,c.crmOrigin))deny()
      let body=''
      for await(const part of req){body+=part;if(body.length>4096)deny()}
      const url=new URL(req.url,c.crmOrigin)
      const uid=url.searchParams.get('uid'),client=url.searchParams.get('client')
      if(url.origin!==c.crmOrigin||url.pathname!=='/bridge'||!uid||!/^[-_a-zA-Z0-9]{20,128}$/.test(uid)||
        !c.clients.includes(client)||!/^[-_.a-zA-Z0-9]{1,128}$/.test(client))deny()
      const tokens=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('auth-token='))
      const token=tokens.length===1&&tokens[0].slice(11)
      const actor=token&&await verifyToken(token)
      if(!actor&&req.method==='GET'){
        // The normal login accepts notification redirects only. Preserve the OAuth request in this tab.
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end('<h1>LegalHub</h1><a href="/login" target="_blank" rel="noopener noreferrer">Войти в CRM</a><p>После входа вернитесь на эту вкладку.</p><a href="/bridge?uid='+uid+'&amp;client='+client+'">Продолжить подключение</a>')
      }
      if(actor?.role!=='admin')deny()
      const csrf=digest([scope,'csrf',token,uid,client])
      if(req.method==='GET'){
        await withPilotEligibility(actor,c.pin,user=>confirm(user,uid,client,'check'))
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end('<h1>LegalHub synthetic analytics</h1><p>'+client+' requests read-only access to TestRezidents for up to one year with a 90-day refresh inactivity limit. No live data.</p><form method="post"><input type="hidden" name="csrf" value="'+csrf+'"><button name="allow" value="yes">Continue</button></form>')
      }
      const form=new URLSearchParams(body)
      if(req.method!=='POST'||req.headers.origin!==c.crmOrigin||form.size!==2||
        form.get('csrf')!==csrf||form.get('allow')!=='yes')deny()
      const pair=await withPilotEligibility(actor,c.pin,user=>confirm(user,uid,client,'approve'))
      // Fragment never travels in the HTTP request or Referer.
      res.writeHead(303,{location:c.issuer+'/bridge#'+[uid,...pair].join('.')});res.end()
    }catch{res.writeHead(403);res.end()}
  }
}

let handler
export default function handle(req,res){
  try{
    if(!handler){
      if(process.env.MCP_BRIDGE_ENABLED!=='true'){res.writeHead(404);return res.end()}
      if(!process.env.JWT_SECRET)deny()
      handler=crmHandler(null,JSON.parse(process.env.BRIDGE_CONFIG))
    }
    return handler(req,res)
  }catch{res.writeHead(503);res.end()}
}
