import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { AnalyticsError } from '../analytics/policy.ts'
import { errors as oauthErrors } from 'oidc-provider'

const hash=value=>createHash('sha256').update(value).digest('hex')
export class McpPrivateStore {
  /** @param {any} db @param {string} key @param {{requireConsent?:boolean,consumeApproval?:Function,consentPins?:Map<string,{consentActorId:number,consentReference:string}>}} [options] */
  constructor(db,key,{requireConsent=false,consumeApproval=undefined,consentPins=undefined}={}){
    this.consumeApproval=consumeApproval;this.db=db;this.key=Buffer.from(key,'base64');this.requireConsent=requireConsent;this.consentPins=consentPins
    if(this.key.length!==32)throw new Error('MCP_PRIVATE_KEY must be 32 random bytes, base64 encoded')
  }
  seal(value,context){if(!context)throw Error('ARTIFACT_CONTEXT_REQUIRED');const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,iv);cipher.setAAD(Buffer.from(context));const body=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);return 'v2.'+Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')}
  open(value,context){if(!context||!value.startsWith('v2.'))throw Error('ARTIFACT_CONTEXT_REQUIRED');const data=Buffer.from(value.slice(3),'base64'),decipher=createDecipheriv('aes-256-gcm',this.key,data.subarray(0,12));decipher.setAAD(Buffer.from(context));decipher.setAuthTag(data.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8'))}
  adapter(){
    const store=this
    return class Adapter {
      constructor(model){this.model=model}
      async upsert(id,payload,expiresIn){
        if(Buffer.byteLength(JSON.stringify(payload))>16384)throw new AnalyticsError(400,'REQUEST_LIMIT')
        const key=hash(id),value=store.seal(payload,this.model+':'+key),expires=new Date(Date.now()+Math.min(expiresIn||3600,this.model==='Grant'?365*86400:this.model==='RefreshToken'?90*86400:604800)*1000)
        await store.db.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires,grant_key,uid,user_code) VALUES (${this.model},${key},${value},${expires},${payload.grantId?hash(payload.grantId):null},${payload.uid?hash(payload.uid):null},${payload.userCode?hash(payload.userCode):null}) ON CONFLICT (model,key) DO UPDATE SET value=excluded.value,expires=excluded.expires,grant_key=excluded.grant_key,uid=excluded.uid,user_code=excluded.user_code`
      }
      async lookup(column,value){
        const [row]=await store.db.$queryRaw(Prisma.sql`SELECT key,value,consumed FROM mcp_private."Artifact" WHERE model=${this.model} AND ${Prisma.raw(column)}=${hash(value)} AND expires>statement_timestamp()`)
        if(!row)return undefined
        const payload=store.open(row.value,this.model+':'+row.key);if(row.consumed)payload.consumed=Number(row.consumed);return payload
      }
      find(id){return this.lookup('key',id)}
      findByUid(uid){return this.lookup('uid',uid)}
      findByUserCode(code){return this.lookup('user_code',code)}
      async consume(id){const n=await store.db.$executeRaw`UPDATE mcp_private."Artifact" SET consumed=extract(epoch FROM statement_timestamp())::bigint WHERE model=${this.model} AND key=${hash(id)} AND consumed IS NULL AND expires>statement_timestamp()`;if(n!==1)throw new oauthErrors.InvalidGrant('Artifact already consumed or expired')}
      async destroy(id){await store.db.$executeRaw`DELETE FROM mcp_private."Artifact" WHERE model=${this.model} AND key=${hash(id)}`}
      async revokeByGrantId(id){await store.db.$executeRaw`DELETE FROM mcp_private."Artifact" WHERE grant_key=${hash(id)}`}
    }
  }
  async locked(org,fn){return this.db.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${org},1))`
    return fn(tx)
  },{timeout:10000,maxWait:500})}
  async enabled(org,tx=this.db){const [row]=await tx.$queryRaw`SELECT enabled,consent_actor,consent_version,consent_reference FROM mcp_private."Organization" WHERE organization=${org}`
    if (row?.enabled !== true) return false
    if (!this.requireConsent) return true
    if (!(row.consent_actor > 0 && row.consent_version === 'aggregate-v1' && row.consent_reference)) return false
    if (!this.consentPins) return true
    const pin = this.consentPins.get(org)
    return Boolean(pin && pin.consentActorId === row.consent_actor && pin.consentReference === row.consent_reference)
  }
  /** @param {any} principal @param {boolean} enabled @param {{version:string,reference:string}|null} [consent] */
  async configure(principal,enabled,consent=null){return this.locked(principal.organizationId,async tx=>{
    await tx.$executeRaw`INSERT INTO mcp_private."Organization" (organization,enabled) VALUES (${principal.organizationId},${enabled}) ON CONFLICT(organization) DO UPDATE SET enabled=excluded.enabled`
    if(enabled&&consent)await tx.$executeRaw`UPDATE mcp_private."Organization" SET consent_actor=${principal.id},consent_version=${consent.version},consent_reference=${consent.reference},consent_at=statement_timestamp() WHERE organization=${principal.organizationId}`
    if(!enabled)await tx.$executeRaw`UPDATE mcp_private."Connection" SET revoked=true WHERE organization=${principal.organizationId}`
    await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,policy_version,reference) VALUES (${principal.organizationId},${principal.id},${enabled?'org_enabled':'org_disabled'},${consent?.version||null},${consent?.reference||null})`
  })}
  async connect(principal,client){return this.locked(principal.organizationId,async tx=>{
    if(!await this.enabled(principal.organizationId,tx))throw new AnalyticsError(403,'INTEGRATION_DISABLED')
    if(this.consumeApproval)await this.consumeApproval(tx,principal,client)
    const [active]=await tx.$queryRaw`SELECT count(*)::int AS n FROM mcp_private."Connection" WHERE organization=${principal.organizationId} AND actor=${principal.id} AND revoked=false AND expires>statement_timestamp()`
    if(active.n>=20)throw new AnalyticsError(429,'CONNECTION_LIMIT')
    const id=randomUUID()
    await tx.$executeRaw`INSERT INTO mcp_private."Connection" (id,organization,actor,session,client,revoked) VALUES (${id},${principal.organizationId},${principal.id},${principal.sessionVersion},${client},false)`
    return id
  })}
  async connection(id,tx=this.db){const [row]=await tx.$queryRaw`SELECT id,organization,actor,session,client,revoked FROM mcp_private."Connection" WHERE id=${id} AND expires>statement_timestamp()`;return row}
  async revoke(principal,id){return this.locked(principal.organizationId,async tx=>{const n=await tx.$executeRaw`UPDATE mcp_private."Connection" SET revoked=true WHERE id=${id} AND organization=${principal.organizationId} AND actor=${principal.id}`;if(n)await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,connection) VALUES (${principal.organizationId},${principal.id},'connection_revoked',${hash(id)})`})}
  async list(principal){return this.db.$queryRaw`SELECT id,client,revoked,created,expires FROM mcp_private."Connection" WHERE organization=${principal.organizationId} AND actor=${principal.id} ORDER BY created DESC LIMIT 50`}
  async quota(scope,limit){const rows=await this.db.$queryRaw`INSERT INTO mcp_private."Quota" (scope,minute,count) VALUES (${hash(scope)},date_trunc('minute',statement_timestamp()),1) ON CONFLICT(scope,minute) DO UPDATE SET count="Quota".count+1 WHERE "Quota".count<${limit} RETURNING count`;if(!rows.length)throw new AnalyticsError(429,'RATE_LIMITED')}
  async journal(connection,tool,outcome){await this.db.$executeRaw`INSERT INTO mcp_private."Journal" (connection,tool,outcome) VALUES (${hash(connection)},${tool},${outcome})`}
}
