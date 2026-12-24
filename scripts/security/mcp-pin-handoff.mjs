// Operator-only. No connection discovery, profile loader, disk output or pilot imports.
import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto'
import {inspectDesignatedPrincipal} from './mcp-designated-principal.mjs'

const refuse = () => { throw Error('PRIVATE_HANDOFF_REFUSED') }
function context(plan) {
  const {selector,target,demoHash,nonce,operator} = plan
  if (![target,demoHash,nonce].every(v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v)) ||
      typeof operator!=='string' || !operator || typeof selector.organizationName!=='string' ||
      typeof selector.email!=='string') refuse()
  return Buffer.from(JSON.stringify(['operator-pin-v1',target,operator,demoHash,nonce,selector.organizationName,selector.email]))
}
function check(pins,plan) {
  const {organizationId:o,principalId:a}=pins
  if (typeof o!=='string'|| !/^[a-zA-Z0-9_-]{1,80}$/.test(o) ||
      !Number.isInteger(a)||a<1||a>2147483647 ||
      createHash('sha256').update(o+':'+a).digest('hex')===plan.demoHash) refuse()
  return {organizationId:o,principalId:a}
}
const bindingSql = `SELECT current_user::text AS actor, session_user::text AS original,
 current_setting('transaction_read_only') AS mode,
 (SELECT ssl AND version IN ('TLSv1.2','TLSv1.3') FROM pg_catalog.pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
 encode(sha256(convert_to(s.system_identifier::text||'|'||d.oid::text||'|'||d.datname,'UTF8')),'hex') AS target
 FROM pg_catalog.pg_control_system() s CROSS JOIN pg_catalog.pg_database d WHERE d.datname=current_database()`

// Caller supplies an independently approved, strict TLS operator client and fresh local key.
export async function sealExactLookup(client,input,key) {
  try {
    const plan=structuredClone(input), aad=context(plan)
    const pins=await client.$transaction(async tx=>{
      for(const sql of ['SET TRANSACTION READ ONLY','SET LOCAL search_path=pg_catalog,pg_temp',
        "SET LOCAL statement_timeout='3000ms'","SET LOCAL lock_timeout='500ms'",
        "SET LOCAL idle_in_transaction_session_timeout='5000ms'"]) await tx.$executeRawUnsafe(sql)
      const rows=await tx.$queryRawUnsafe(bindingSql)
      const r=rows[0]
      if(rows.length!==1||r.target!==plan.target||r.actor!==plan.operator||r.original!==plan.operator||
         r.mode!=='on'||r.tls!==true) refuse()
      const result=await inspectDesignatedPrincipal(tx,plan.selector)
      if(!result.public.identityResolutionComplete) refuse()
      return check(result.privatePins,plan)
    },{maxWait:5000,timeout:5000})
    const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(aad)
    return Buffer.concat([iv,cipher.update(JSON.stringify(pins)),cipher.final(),cipher.getAuthTag()])
  } catch { refuse() }
}

// Private return for local operator only. Independently compare proposed SQL/template inputs.
export function openLocalPins(packet,plan,key) {
  try {
    if(!Buffer.isBuffer(packet)||packet.length<29||packet.length>512) refuse()
    const decipher=createDecipheriv('aes-256-gcm',key,packet.subarray(0,12))
    decipher.setAAD(context(plan))
    decipher.setAuthTag(packet.subarray(-16))
    const pins=check(JSON.parse(Buffer.concat([decipher.update(packet.subarray(12,-16)),decipher.final()]).toString()),plan)
    return pins
  } catch { refuse() }
}
export function verifyLocalPins(packet,plan,key,proposed) {
  try {
    const pins=openLocalPins(packet,plan,key)
    if(pins.organizationId!==proposed.organizationId||pins.principalId!==proposed.principalId) refuse()
    return 'LOCAL_PINS_MATCH'
  } catch { refuse() }
}
export function verifyInstallationPins(packet,plan,key,sql,template) {
  try {
    if(template.version!==4 || template.crm.targetHash!==plan.target ||
       template.sharedDemoBindingSha256!==plan.demoHash || !Array.isArray(template.pilots) ||
       template.pilots.length!==1 || sql.expected_crm_target_sha256!==plan.target) refuse()
    const pilot=template.pilots[0], pins=openLocalPins(packet,plan,key)
    if(sql.pilot_organization_id!==pins.organizationId || sql.pilot_actor_id!==String(pins.principalId) ||
       pilot.organization!==pins.organizationId || pilot.consentActorId!==pins.principalId) refuse()
    return 'INSTALLATION_PINS_MATCH'
  } catch { refuse() }
}

// Local-only import of two independent protected transcriptions, never a lookup.
// Custody and operator identity must be established outside this comparison.
export function sealCoordinatorTransfer(plan,key,observed,confirmed) {
  try {
    const aad=context(plan)
    for(const entry of [observed,confirmed]){
      if(entry.matches!==1 || entry.target!==plan.target || entry.operator!==plan.operator ||
         entry.organizationName!==plan.selector.organizationName || entry.email!==plan.selector.email ||
         entry.status!=='active'||entry.role!=='admin'||entry.restrictedAccess!==false) refuse()
    }
    const pins=check(observed,plan), other=check(confirmed,plan)
    if(pins.organizationId!==other.organizationId||pins.principalId!==other.principalId) refuse()
    const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(aad)
    return Buffer.concat([iv,cipher.update(JSON.stringify(pins)),cipher.final(),cipher.getAuthTag()])
  } catch { refuse() }
}
