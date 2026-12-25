// Review only. No imports by either handler. CRM and MCP have disjoint capabilities.
import {z} from 'zod'
import {verifyToken} from '../../src/lib/authToken.ts'
import {withPilotEligibility} from '../../src/lib/mcp/pilotEligibility.ts'
import {deny,digest,distinctKeys,nonce,read,scopeOf,seal} from '../protocol.mjs'

const hash=z.string().regex(/^[0-9a-f]{64}$/)
const query=z.strictObject({scope:hash,client:z.string(),phase:z.enum(['consent','use']),
  binding:hash,nonce:hash,time:z.number().int(),version:z.number().int().nonnegative().nullable()})
const reply=z.strictObject({challenge:hash,version:z.number().int().nonnegative(),time:z.number().int()})
const scope=c=>{
  if(c.pilot!=='TestRezidents')deny()
  return digest(['native-v1',scopeOf(c)])
}

// Native CRM only. No private client. Same session verification as CRM getUser,
// plus current administrator check for every decision, including use without a browser.
export function nativeAuthority(config,crm,signing,peer){
  distinctKeys(signing,peer)
  const c=structuredClone(config),expected=scope(c)
  return async(packet,browser)=>{
    const q=read(packet,peer,query)
    if(q.scope!==expected||!c.clients.includes(q.client))deny()
    let actor
    if(q.phase==='consent'){
      if(!browser||browser.method!=='POST'||browser.origin!==c.crmOrigin||browser.allow!=='yes'||
        !browser.token||browser.csrf!==digest(['native-csrf',browser.token,packet])||q.version!==null)deny()
      actor=await verifyToken(browser.token)
      if(!actor||actor.role!=='admin')deny()
    }else{
      if(browser||q.version===null)deny()
      actor={...c.pin,sessionVersion:q.version}
    }
    await withPilotEligibility(actor,c.pin,async principal=>{
      if(!Number.isSafeInteger(principal.sessionVersion)||principal.sessionVersion<0)deny()
      await crm.$transaction(async tx=>{
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout='800ms'")
        const [safe]=await tx.$queryRaw`SELECT 1 FROM pg_catalog.pg_roles r
          WHERE r.rolname=current_user AND current_user=session_user AND r.rolcanlogin
          AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
          AND NOT EXISTS(SELECT FROM pg_catalog.pg_auth_members WHERE member=r.oid OR roleid=r.oid)`
        if(!safe)deny()
        const current=await tx.user.findFirst({where:{id:principal.id,organizationId:principal.organizationId,
          role:'admin',restrictedAccess:false,sessionVersion:principal.sessionVersion,
          organization:{status:'active'}},select:{id:true}})
        if(!current)deny()
      },{maxWait:400,timeout:1400})
    })
    if(Math.abs(Date.now()-q.time)>3000)deny()
    return seal({challenge:digest(q),version:actor.sessionVersion,time:Date.now()},signing)
  }
}

// Private side receives only signatures. Consent and protected operation callbacks
// must use the supplied locked transaction. No nested pool or cross-DB writes.
export function nativePrivate(config,store,signing,peer){
  distinctKeys(signing,peer)
  const c=structuredClone(config),expected=scope(c),{id,organizationId:org}=c.pin
  const challenge=(client,phase,binding,version)=>{
    if(!c.clients.includes(client))deny()
    const q=query.parse({scope:expected,client,phase,binding,version,nonce:nonce(),time:Date.now()})
    return {q,packet:seal(q,signing)}
  }
  async function commit(tx,q,answer){
    const r=read(answer,peer,reply)
    if(r.challenge!==digest(q)||Math.abs(Date.now()-q.time)>3000||
       (q.version!==null&&r.version!==q.version)||!await store.enabled(org,tx))deny()
    const key=digest([expected,q.phase,q.client,q.phase==='consent'?q.binding:q.nonce])
    const n=await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
      VALUES ('NativeOnceV1',${key},'spent',statement_timestamp()+interval '1 hour')
      ON CONFLICT DO NOTHING`
    if(n!==1)deny()
    return r.version
  }
  return {
    consent(client,uid){
      if(!hash.safeParse(uid).success)deny()
      const {q,packet}=challenge(client,'consent',digest(uid),null)
      return {packet,accept:answer=>store.locked(org,async tx=>{
        const version=await commit(tx,q,answer)
        const [row]=await tx.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Connection"
          WHERE organization=${org} AND actor=${id} AND NOT revoked AND expires>statement_timestamp()`
        if(row.n>=20)deny()
        const grant=nonce()
        await tx.$executeRaw`INSERT INTO mcp_private."Connection" (id,organization,actor,session,client,revoked)
          VALUES (${grant},${org},${id},${version},${client},false)`
        return grant
      })}
    },
    use(client,grant,ask,operation){
      return store.locked(org,async tx=>{
        const row=await store.connection(grant,tx)
        if(!row||row.actor!==id||row.revoked||row.organization!==org||row.client!==client)deny()
        const {q,packet}=challenge(client,'use',digest(grant),row.session)
        const answer=await ask(packet)
        await commit(tx,q,answer)
        if(!await store.connection(grant,tx))deny()
        const value=await operation(tx)
        if(Math.abs(Date.now()-q.time)>3000)deny()
        return value
      })
    }
  }
}
