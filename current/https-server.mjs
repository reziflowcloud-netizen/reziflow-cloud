import {PrismaClient} from '@prisma/client'
import {read,seal,digest,deny,scopeOf,distinctKeys,trusted} from '../serving/protocol.mjs'
import {strictUrl,hostedTransportRouteHash} from '../src/lib/mcp/hostedProfile.mjs'
import {requestSchema,responseLimit,refused,output} from './https-client.mjs'
import {createReader} from './reader.mjs'

const role='legalhub_testrezidents_current'
export function readerDatabaseUrl(identity,databaseUrl){
  const route=structuredClone(identity.transport)
  if(!['direct','supavisor-session'].includes(route?.kind))deny()
  route.username=role+(route.kind==='direct'?'':'.'+route.projectRef)
  const u=strictUrl(databaseUrl,role,identity.caSha256,false,route)
  if(u.pathname!=='/postgres'||hostedTransportRouteHash(databaseUrl,route)!==identity.routeHash)deny()
  for(const [k,v] of Object.entries({connection_limit:'1',pool_timeout:'2',connect_timeout:'2',socket_timeout:'5'}))
    if(u.searchParams.get(k)!==v)deny()
  u.searchParams.set('schema','legalhub_current')
  return u.href
}
export function hostedReader(config,current,signing,peer){
  if(current?.enabled!==true)deny()
  const db=new PrismaClient({datasourceUrl:readerDatabaseUrl(config.identity,current.databaseUrl),log:[]})
  return readerHandler(config,db,current.selectionKey,signing,peer)
}
export function readerHandler(config,db,selectionKey,signing,peer){
  distinctKeys(signing,peer)
  if(config.pilot!=='TestRezidents'||typeof selectionKey!=='string')deny()
  const secret=Buffer.from(selectionKey,'base64')
  if(secret.length!==32||secret.toString('base64')!==selectionKey)deny()
  const {pin,authorityOrigin}=structuredClone(config)
  const scope=scopeOf(config),run=createReader(db,Date.now,{selectionKey:secret}),seen=new Map()
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    try{
      if(req.method!=='POST'||req.url!=='/current'||!trusted(req,authorityOrigin)||
        req.headers.cookie||req.headers.authorization||req.headers.origin)deny()
      let packet=''
      for await(const part of req){packet+=part;if(packet.length>4096)deny()}
      const q=read(packet,peer,requestSchema)
      if(q.scope!==scope||q.audience!==authorityOrigin+'/current'||
        q.actor.id!==pin.id||q.actor.organizationId!==pin.organizationId)deny()
      const now=Date.now()
      for(const [id,expires] of seen)if(expires<now)seen.delete(id)
      if(seen.has(q.nonce)||seen.size>=1024)deny()
      seen.set(q.nonce,q.time+3000)
      let value
      try{
        value=output[q.cmd.action].parse(await run(q.actor,q.cmd))
      }catch(error){
        value=refused.parse({error:error?.message})
      }
      const signature=seal({challenge:digest(q),payload:digest(value),time:Date.now()},signing)
      const reply=JSON.stringify([value,signature])
      if(Buffer.byteLength(reply)>responseLimit||Date.now()-q.time>12000)deny()
      res.setHeader('Content-Type','application/json')
      res.end(reply)
    }catch{res.writeHead(403);res.end()}
  }
}
