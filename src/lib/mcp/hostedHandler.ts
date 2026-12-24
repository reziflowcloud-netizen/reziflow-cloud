import type {NextApiRequest,NextApiResponse} from 'next'
import {mcpHostingConfig} from './hostingConfig.mjs'
import {mcpRuntime} from './runtime'
import {createMcpApp} from './server.mjs'
import {createHmac} from 'node:crypto'
import {isIP} from 'node:net'
import {verifyIsolatedPilotProxy} from './isolatedPilotProxy'
import {hostedProfileEdgeConfig,verifyHostedProfileNodeProof} from './hostedProfileIngress'
// Request object identity can be marked only here, never by a supplied header.
const ingress=new WeakSet<object>()
const scopes=new WeakMap<object,string>()
let application:ReturnType<typeof createMcpApp>|undefined
export async function hostedMcpHandler(req:NextApiRequest,res:NextApiResponse){
  try{
    const config=mcpHostingConfig()
    if(!config){res.status(404).end();return}
    if(config.hostedProfile){
      const edge=await hostedProfileEdgeConfig()
      if(!edge||edge.host!==config.host||edge.issuer!==config.issuer||config.testTransport&&!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress||'')||!await verifyHostedProfileNodeProof(edge,process.env,req.method||'',req.url||'',String(req.headers.host||''),String(req.headers['x-legalhub-hosted-proof']||''),String(req.headers['x-legalhub-hosted-stamp']||''))){res.status(403).end();return}
    }
    if(config.localTls&&(!['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress||'')||!await verifyIsolatedPilotProxy(process.env,req.method||'',req.url||'',String(req.headers.host||''),String(req.headers['x-legalhub-local-proof']||''),String(req.headers['x-legalhub-local-stamp']||''),String(req.headers['x-forwarded-proto']||''),String(req.headers['x-forwarded-host']||'')))){res.status(403).end();return}
    if(req.headers.host!==config.host||(!config.hostedProfile&&!config.localQa&&(process.env.VERCEL!=='1'||req.headers['x-forwarded-proto']!=='https'))||(req.headers['x-forwarded-host']&&req.headers['x-forwarded-host']!==config.host)){res.status(403).end();return}
    const candidate=config.localQa||config.testTransport?req.socket.remoteAddress:String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'').split(',')[0].trim()
    const ip=candidate&&isIP(candidate)?candidate:'unknown',quotaKey=createHmac('sha256',Buffer.from(config.privateKey,'base64')).update('legalhub-ingress-quota-v1').digest()
    scopes.set(req,createHmac('sha256',quotaKey).update(ip).digest('hex'))
    delete req.headers.forwarded;delete req.headers['x-legalhub-proxy'];delete req.headers['x-forwarded-for']
    req.headers['x-forwarded-host']=config.host;req.headers['x-forwarded-proto']=config.localQa&&!config.localTls&&!config.hostedProfile?'http':'https'
    ingress.add(req)
    const runtime=await mcpRuntime()
    application??=createMcpApp({enabled:true,issuer:config.issuer,pathPrefix:'/api/legalhub',syntheticHttp:config.localQa&&!config.localTls,clients:config.manifest.clients,cookieKeys:config.cookieKeys,jwks:config.jwks,store:runtime.store,analytics:runtime.analytics,trustedProxySecret:undefined,ingressGuard:(r:object)=>ingress.has(r),ingressScope:(r:object)=>scopes.get(r)})
    await new Promise<void>(resolve=>{res.once('finish',resolve);res.once('close',resolve);application!.app(req,res)})
  }catch{if(!res.headersSent)res.status(503).json({error:'MCP_UNAVAILABLE'});else res.end()}
}
