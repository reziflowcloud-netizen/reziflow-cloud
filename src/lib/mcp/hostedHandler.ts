import type {NextApiRequest,NextApiResponse} from 'next'
import {mcpHostingConfig} from './hostingConfig.mjs'
import {mcpRuntime} from './runtime'
import {createMcpApp} from './server.mjs'
// Request object identity can be marked only here, never by a supplied header.
const ingress=new WeakSet<object>()
let application:ReturnType<typeof createMcpApp>|undefined
export async function hostedMcpHandler(req:NextApiRequest,res:NextApiResponse){
  try{
    const config=mcpHostingConfig()
    if(!config){res.status(404).end();return}
    if(req.headers.host!==config.host||(!config.localQa&&(process.env.VERCEL!=='1'||req.headers['x-forwarded-proto']!=='https'))||(req.headers['x-forwarded-host']&&req.headers['x-forwarded-host']!==config.host)){res.status(403).end();return}
    delete req.headers.forwarded;delete req.headers['x-legalhub-proxy'];delete req.headers['x-forwarded-for']
    req.headers['x-forwarded-host']=config.host;req.headers['x-forwarded-proto']=config.localQa?'http':'https'
    ingress.add(req)
    const runtime=await mcpRuntime()
    application??=createMcpApp({enabled:true,issuer:config.issuer,pathPrefix:'/api/legalhub',syntheticHttp:config.localQa,clients:config.manifest.clients,cookieKeys:config.cookieKeys,jwks:config.jwks,store:runtime.store,analytics:runtime.analytics,ingressGuard:(r:object)=>ingress.has(r)})
    await new Promise<void>(resolve=>{res.once('finish',resolve);res.once('close',resolve);application!.app(req,res)})
  }catch{if(!res.headersSent)res.status(503).json({error:'MCP_UNAVAILABLE'});else res.end()}
}
