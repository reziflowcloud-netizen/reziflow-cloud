import {readFileSync} from 'node:fs'
import {createHash,createPrivateKey,createPublicKey} from 'node:crypto'
import {verifyToken} from '../src/lib/authToken.ts'
import {withPilotEligibility} from '../src/lib/mcp/pilotEligibility.ts'
import {createAnalyticsService} from '../src/lib/analytics/service.ts'
import {distinctKeys,scopeOf,trusted,request,read,seal,digest,nonce,deny} from './protocol.mjs'

// Mounted on the CRM origin behind its normal login. No password endpoint here.
export function crmHandler(db,input){
  if(input?.config?.enabled!==true)return (_,res)=>{res.writeHead(404);res.end()}
  const c=structuredClone(input.config),scope=scopeOf(c)
  const signing=createPrivateKey(input.signing),peer=createPublicKey(input.peer)
  distinctKeys(signing,peer)
  const {catalog}=createAnalyticsService(db,null)
  const build=c.pilot?createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'):null
  const eligible=actor=>withPilotEligibility(actor,c.pin,async principal=>{
    if(!c.pilot)return catalog(principal)
    // Only the pinned personal admin, including every refresh and tool decision.
    if(!Number.isInteger(principal.sessionVersion)||principal.sessionVersion<0)deny()
    return db.$transaction(async tx=>{
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
      await tx.$executeRawUnsafe("SET LOCAL statement_timeout='1000ms'")
      const [role]=await tx.$queryRaw`SELECT r.oid::text AS id,r.rolname::text AS name,
        current_database()::text AS dbname,d.oid::text AS dboid
        FROM pg_catalog.pg_roles r,pg_catalog.pg_database d WHERE d.datname=current_database() AND r.rolname=current_user AND current_user=session_user
        AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolinherit)
        AND NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
        AND NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles a ON m.member=a.oid
          WHERE m.roleid=r.oid AND (a.rolsuper OR a.rolbypassrls OR m.inherit_option OR m.set_option))`
      if(!role)deny()
      const match=await tx.user.findFirst({where:{id:principal.id,organizationId:principal.organizationId,
        restrictedAccess:false,role:'admin',sessionVersion:principal.sessionVersion,
        organization:{status:'active'}},select:{id:true}})
      if(!match)deny()
      const inputs=digest([c,process.env.AUTHORITY_DATABASE_URL,process.env.JWT_SECRET,
        createPublicKey(signing).export({format:'pem',type:'spki'})])
      return digest([role.id,role.name,role.dbname,role.dboid,build,inputs])
    },{maxWait:400,timeout:1800})
  })
  const key=(...parts)=>digest([scope,...parts])
  const approval=client=>key('approval',client)
  const ticket=(phase,client,uid,value)=>key(phase,client,uid,value)
  const transaction=fn=>db.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='400ms'")
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='1000ms'")
    await tx.$executeRaw`DELETE FROM bridge.state WHERE key IN
      (SELECT key FROM bridge.state WHERE expires<now() LIMIT 32 FOR UPDATE SKIP LOCKED)`
    return fn(tx)
  },{maxWait:500,timeout:1800})
  async function decide(packet){
    const q=read(packet,peer,request)
    if(q.scope!==scope||!c.clients.includes(q.client))deny()
    const version=c.pilot?q.version:await transaction(async tx=>{
      const n=await tx.$executeRaw`INSERT INTO bridge.state VALUES
        (${key('seen',q.nonce)},0,now()+interval '15 seconds') ON CONFLICT DO NOTHING`
      if(n!==1)deny()
      const rows=q.phase==='grant'
        ?await tx.$queryRaw`SELECT version FROM bridge.state WHERE key=${approval(q.client)}
          AND version=${q.version} AND expires>now()`
        :await tx.$queryRaw`DELETE FROM bridge.state WHERE key=${ticket(q.phase,q.client,q.binding,q.handle)}
          AND expires>now() RETURNING version`
      if(rows.length!==1)deny()
      if(q.phase==='approve')await tx.$executeRaw`INSERT INTO bridge.state VALUES
        (${approval(q.client)},${rows[0].version},now()+interval '1 hour')
        ON CONFLICT(key) DO UPDATE SET version=excluded.version,expires=excluded.expires`
      return rows[0].version
    })
    const witness=await eligible({...c.pin,sessionVersion:version})
    if(Math.abs(Date.now()-q.time)>3000)deny()
    return seal({challenge:digest(q),version,time:Date.now(),...(c.pilot?{witness}:{})},signing)
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' "+new URL(c.issuer).origin)
    try{
      if(!trusted(req,c.crmOrigin))deny()
      let body=''
      for await(const part of req){body+=part;if(body.length>4096)deny()}
      if(req.method==='POST'&&req.url==='/decision'){
        if(req.headers.cookie||req.headers.authorization||req.headers.origin)deny()
        return res.end(await decide(body))
      }
      const url=new URL(req.url,c.crmOrigin)
      const uid=url.searchParams.get('uid'),client=url.searchParams.get('client')
      if(url.origin!==c.crmOrigin||url.pathname!=='/bridge'||!uid||!/^[-_a-zA-Z0-9]{20,128}$/.test(uid)||
        !c.clients.includes(client)||!/^[-_.a-zA-Z0-9]{1,128}$/.test(client))deny()
      const tokens=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('auth-token='))
      const token=tokens.length===1&&tokens[0].slice(11)
      const actor=token&&await verifyToken(token)
      if(!actor&&req.method==='GET'){
        res.writeHead(303,{location:'/login?next='+encodeURIComponent(url.pathname+url.search)});return res.end()
      }
      if(c.pilot&&actor?.role!=='admin')deny()
      await eligible(actor)
      const csrf=key('csrf',token,uid,client)
      if(req.method==='GET'){
        res.setHeader('Content-Type','text/html; charset=utf-8')
        return res.end('<h1>LegalHub synthetic analytics</h1><p>'+client+' requests read-only access '+(c.pilot?'for up to one year with a 90-day refresh inactivity limit':'for one hour')+'. No live data.</p><form method="post"><input type="hidden" name="csrf" value="'+csrf+'"><button name="allow" value="yes">Continue</button></form>')
      }
      const form=new URLSearchParams(body)
      if(req.method!=='POST'||req.headers.origin!==c.crmOrigin||form.get('csrf')!==csrf||form.get('allow')!=='yes')deny()
      const pair=c.pilot?['view','approve'].map(phase=>Buffer.from(seal({
        scope,phase,nonce:nonce(),time:Date.now(),client,handle:nonce(),
        binding:digest(uid),version:actor.sessionVersion
      },signing)).toString('base64url')):[nonce(),nonce()]
      if(!c.pilot)await transaction(async tx=>{
        for(const [i,phase] of ['view','approve'].entries()){
          const id=ticket(phase,client,digest(uid),pair[i])
          await tx.$executeRaw`INSERT INTO bridge.state VALUES (${id},${actor.sessionVersion},now()+interval '90 seconds')`
        }
      })
      // Fragment never travels in the HTTP request or Referer.
      res.writeHead(303,{location:c.issuer+'/bridge#'+[uid,...pair].join('.')});res.end()
    }catch{res.writeHead(403);res.end()}
  }
}

import {PrismaClient} from '@prisma/client'
let handler
export default function handle(req,res){
  try{
    if(!handler){
      if(process.env.MCP_AUTHORITY_ENABLED!=='true'){res.writeHead(404);return res.end()}
      if(!process.env.AUTHORITY_DATABASE_URL||!process.env.JWT_SECRET)deny()
      handler=crmHandler(new PrismaClient({datasourceUrl:process.env.AUTHORITY_DATABASE_URL,log:[]}),
        JSON.parse(process.env.AUTHORITY_CONFIG))
    }
    return handler(req,res)
  }catch{res.writeHead(503);res.end()}
}
