import {hostedReader} from '../current/https-server.mjs'
import {PrismaClient} from '@prisma/client'
import {createHash,createPrivateKey,createPublicKey} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {strictUrl,hostedTransportRouteHash} from '../src/lib/mcp/hostedProfile.mjs'
import {identityRole,assertIdentityEnvironment} from './identity.mjs'
import {distinctKeys,scopeOf,trusted,request,sessionRequest,read,seal,digest,deny} from './protocol.mjs'

function checkRoute(c,raw){
  const edge=c.identity,u=new URL(raw)
  if(typeof __PILOT_TEST__!=='undefined'&&__PILOT_TEST__){
    if(process.env.VERCEL||c.authorityOrigin!=='https://localhost:3446'||
      u.host!=='localhost:25431'||u.pathname!=='/crm_fixture'||u.username!==edge.role||
      !u.searchParams.get('host')?.startsWith('/'))deny()
    return
  }
  const route=edge.transport
  if(edge.role!=='legalhub_testrezidents_identity'||!route||u.pathname!=='/postgres')deny()
  strictUrl(raw,edge.role,edge.caSha256,false,route)
  if(route.kind==='supavisor-session'?!/^[a-z0-9]{20}$/.test(route.projectRef):
    !/^db[.][a-z0-9]{20}[.]supabase[.]co$/.test(u.hostname))deny()
  if(hostedTransportRouteHash(raw,route)!==edge.routeHash)deny()
  for(const [key,value] of Object.entries({connection_limit:'1',connect_timeout:'2',pool_timeout:'2',socket_timeout:'5'}))
    if(u.searchParams.get(key)!==value)deny()
}

const pem=key=>key.export({format:'pem',type:'spki'})
export function authorityHandler(db,input){
  if(input?.config?.enabled!==true)return (_,res)=>{res.writeHead(404);res.end()}
  assertIdentityEnvironment()
  const c=structuredClone(input.config),scope=scopeOf(c),url=process.env.AUTHORITY_DATABASE_URL
  if(c.pilot!=='TestRezidents')deny()
  checkRoute(c,url)
  const signing=createPrivateKey(input.signing),peer=createPublicKey(input.peer),session=createPublicKey(input.session)
  distinctKeys(signing,peer)
  distinctKeys(signing,session)
  if(peer.equals(session))deny()
  const build=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')
  const inputs=digest([c,url,pem(session),pem(createPublicKey(signing)),pem(peer)])
  const eligible=version=>{
    if(!Number.isSafeInteger(version)||version<0)deny()
    return db.$transaction(async tx=>{
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout='1000ms'")
      const role=await identityRole(tx,c)
      const match=await tx.user.findFirst({where:{id:c.pin.id,organizationId:c.pin.organizationId,
        restrictedAccess:false,role:'admin',sessionVersion:version,
        organization:{status:'active'}},select:{id:true}})
      if(!match)deny()
      return digest([role.id,role.name,role.dbname,role.dboid,build,inputs])
    },{maxWait:400,timeout:1800})
  }
  const seen=new Map()
  let current
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    try{
      if(req.url==='/current'){
        if(input.current?.enabled!==true){res.writeHead(404);return res.end()}
        current??=hostedReader(c,input.current,signing,peer)
        return current(req,res)
      }
      const browser=req.url==='/session'
      if(!trusted(req,c.authorityOrigin)||req.method!=='POST'||(!browser&&req.url!=='/decision')||
        req.headers.cookie||req.headers.authorization||req.headers.origin)deny()
      let body=''
      for await(const part of req){body+=part;if(body.length>4096)deny()}
      const q=browser?read(body,session,sessionRequest):read(body,peer,request)
      if(q.scope!==scope||!c.clients.includes(q.client))deny()
      if(browser&&(q.audience!==c.authorityOrigin+'/session'||q.actor!==c.pin.id||
        q.organization!==c.pin.organizationId))deny()
      const now=Date.now()
      for(const [id,expires] of seen)if(expires<now)seen.delete(id)
      if(seen.has(q.nonce)||seen.size>=1024)deny()
      seen.set(q.nonce,q.time+3000)
      const witness=await eligible(q.version)
      if(Math.abs(Date.now()-q.time)>3000)deny()
      const challenge=digest(q),time=Date.now()
      if(!browser)return res.end(seal({challenge,version:q.version,time,witness},signing))
      // Replaying the same signed approval on another worker yields identical
      // tickets with the original expiry. MCP atomically consumes the binding.
      const pair=q.phase==='check'?[]:['view','approve'].map(phase=>Buffer.from(seal({
        scope,phase,nonce:digest([q.nonce,phase]),time:q.time,client:q.client,
        handle:digest([challenge,phase]),binding:q.binding,version:q.version
      },signing)).toString('base64url'))
      res.end(seal({challenge,time,pair},signing))
    }catch{res.writeHead(403);res.end()}
  }
}

let handler
export default function handle(req,res){
  try{
    if(!handler){
      if(process.env.MCP_AUTHORITY_ENABLED!=='true'){res.writeHead(404);return res.end()}
      assertIdentityEnvironment()
      const input=JSON.parse(process.env.AUTHORITY_CONFIG)
      checkRoute(input.config,process.env.AUTHORITY_DATABASE_URL)
      handler=authorityHandler(new PrismaClient({datasourceUrl:process.env.AUTHORITY_DATABASE_URL,log:[]}),input)
    }
    return handler(req,res)
  }catch{res.writeHead(503);res.end()}
}
