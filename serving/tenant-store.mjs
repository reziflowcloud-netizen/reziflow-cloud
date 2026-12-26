import { HostedMcpPrivateStore } from '../src/lib/mcp/hostedProfileAdmission.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { digest as hash } from './protocol.mjs'
import { AnalyticsError } from '../src/lib/analytics/policy.ts'
const reject=()=>{throw new AnalyticsError(403,'CONSENT_REQUIRED')}
const route='/tenant-controls'
const binding = (p,client) => hash(['reports-v1',p.organizationId,p.id,client])
const levels=['off','reports','current']

// Keep organization eligibility, provider choice and the final OAuth consent separate.
// The existing core validates interaction, client, audience, session and PKCE.
export class TenantStore extends HostedMcpPrivateStore {
  constructor(ledger,key,pins,check,clients) {
    super(ledger,key,{requireConsent:true,consentPins:pins})
    this.clients=clients
    this.policy='tenant-consent-loopback-v1'
    this.check=check
    this.consumeApproval=async(tx,p,client)=>{
      const approval=await this.requireProvider(tx,p,client)
      if(!p.nonce||approval.nonce!==p.nonce||(p.current&&approval.mode!=='current'))reject()
    }
  }
  // Index only the hash of the random connection id on each Grant. Never
  // scan/decrypt other organizations' OAuth artifacts to render statuses.
  adapter(){
    const Base=super.adapter(),db=this.db
    return class extends Base {
      async upsert(id,payload,ttl){
        await super.upsert(id,payload,ttl)
        if(this.model==='Grant' && payload.accountId){
          const digest=createHash('sha256').update(id).digest('hex')
          await db.$executeRaw`UPDATE mcp_private."Artifact" SET uid=${hash(payload.accountId)}
            WHERE model='Grant' AND key=${digest}`
        }
      }
    }
  }
  async connected(tx,p,client){
    const rows=await tx.$queryRaw`SELECT id FROM mcp_private."Connection" WHERE organization=${p.organizationId}
      AND actor=${p.id} AND session=${p.sessionVersion} AND client=${client}
      AND NOT revoked AND expires>statement_timestamp() LIMIT 21`
    if(rows.length>20) reject()
    if(!rows.length) return 'off'
    const keys=rows.map(row=>hash(row.id))
    const grants=await tx.$queryRaw`SELECT g.key,g.value FROM mcp_private."Artifact" g
      WHERE g.model='Grant' AND g.uid=ANY(${keys}::text[]) AND g.expires>statement_timestamp()
        AND EXISTS(SELECT FROM mcp_private."Artifact" t WHERE t.grant_key=g.key
          AND t.model IN ('AccessToken','RefreshToken') AND t.consumed IS NULL
          AND t.expires>statement_timestamp()) LIMIT 21`
    if(grants.length>20) reject()
    let granted='off'
    for(const row of grants){
      const g=this.open(row.value,'Grant:'+row.key)
      const scope=g.resources?.[this.resource]||''
      if(g.clientId!==client || !rows.some(item=>item.id===g.accountId) || !scope.split(' ').includes('analytics:read')) continue
      if(scope.split(' ').includes('crm.current:read'))return 'current'
      granted='reports'
    }
    return granted
  }
  async permission(tx,p,client) {
    if(!this.clients.has(client)) reject()
    const key=binding(p,client)
    const [row]=await tx.$queryRaw`SELECT value FROM mcp_private."Artifact"
      WHERE model='ProviderConsentV1' AND key=${key} AND expires>statement_timestamp()`
    return row ? this.open(row.value,'ProviderConsentV1:'+key) : null
  }
  async choice(p,client){
    const approval=await this.permission(this.db,p,client)
    const name=await this.check(p,this.db)
    if(!approval||approval.session!==p.sessionVersion)return {mode:'off',name}
    return {mode:approval.mode,nonce:approval.nonce,name}
  }
  async requireProvider(tx,p,client) {
    const approval=await this.permission(tx,p,client)
    if(!['reports','current'].includes(approval?.mode)||approval.session!==p.sessionVersion) reject()
    await this.check(p,tx)
    return approval
  }
  async connection(id,tx=this.db) {
    const row=await super.connection(id,tx)
    if(row&&!row.revoked) await this.requireProvider(tx,{
      id:row.actor,organizationId:row.organization,sessionVersion:row.session
    },row.client)
    return row
  }
  async controls(p,token,change) {
    return this.locked(p.organizationId,async tx=>{
      const name=await this.check(p,tx)
      if(!await this.enabled(p.organizationId,tx)) reject()
      const items=[]
      for(const [client,label] of this.clients){
        const prior=await this.permission(tx,p,client)
        const mode=prior?.session===p.sessionVersion&&levels.includes(prior.mode)?prior.mode:'off'
        const csrf=hash([route,token,client,mode,prior?.nonce])
        if(change?.client===client){
          if(change.csrf!==csrf || !levels.includes(change.mode)||change.mode===mode) reject()
          // Renewing consent must never revive an older account or refresh token.
          const stale=await tx.$queryRaw`UPDATE mcp_private."Connection" SET revoked=true
            WHERE organization=${p.organizationId} AND actor=${p.id} AND client=${client}
              AND NOT revoked AND expires>statement_timestamp() RETURNING id`
          for(const row of stale) await tx.$executeRaw`INSERT INTO mcp_private."ControlAudit" (organization,actor,kind,connection)
            VALUES (${p.organizationId},${p.id},'connection_revoked',${hash(row.id)})`
          const key=binding(p,client)
          const value=this.seal({mode:change.mode,session:p.sessionVersion,nonce:randomUUID(),
            time:Date.now()},'ProviderConsentV1:'+key)
          await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
            VALUES ('ProviderConsentV1',${key},${value},statement_timestamp()+interval '365 days')
            ON CONFLICT (model,key) DO UPDATE SET value=excluded.value,expires=excluded.expires`
          await this.check(p,tx)
        }
        const granted=!change&&mode!=='off'?await this.connected(tx,p,client):'off'
        items.push({client,label,mode,granted,connected:granted!=='off',csrf})
      }
      return {items,name,resource:this.resource}
    })
  }
}
