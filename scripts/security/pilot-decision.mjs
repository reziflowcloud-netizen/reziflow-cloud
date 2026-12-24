// Server-only, in-memory synthetic interface. No route, environment or connection loader.
import {createHash,randomBytes,sign,verify} from 'node:crypto'
import {z} from 'zod'
import {AnalyticsError,ANALYTICS_CATALOG} from '../../src/lib/analytics/policy.ts'
import {summaryOutput} from '../../src/lib/mcp/schemas.mjs'
import {isMcpDemo} from '../../src/lib/mcp/demoPolicy.ts'

export const nonce=()=>randomBytes(32).toString('hex')
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const deny=()=>{throw new AnalyticsError(403,'PILOT_REFUSED')}
const hash=z.string().regex(/^[0-9a-f]{64}$/)
export const request=z.strictObject({
  scope:hash, nonce:hash, time:z.number().int(), client:z.string().min(1).max(128),
  phase:z.enum(['view','approve','grant']), handle:hash, binding:hash, version:z.number().int().nonnegative().nullable(),
})
const response=z.strictObject({challenge:hash,version:z.number().int().nonnegative(),time:z.number().int()})
export function seal(body,key) {
  const data=JSON.stringify(body)
  return JSON.stringify([data,sign(null,Buffer.from(data),key).toString('base64url')])
}
export function read(packet,key,schema) {
  if(typeof packet!=='string'||packet.length>4096) deny()
  const [data,signature]=z.tuple([z.string(),z.string()]).parse(JSON.parse(packet))
  if(!verify(null,Buffer.from(data),key,Buffer.from(signature,'base64url'))) deny()
  const value=schema.parse(JSON.parse(data))
  if(Math.abs(Date.now()-value.time)>3000) deny()
  return value
}
export function pilotScope(config) {
  const {pin,issuer,clients,consent,release,enabled}=config
  if(enabled!==true||!( /^http:\/\/127\.0\.0\.1:[0-9]+$/.test(issuer)||issuer==='https://127.0.0.1:3443/api/legalhub')||
    !Number.isSafeInteger(pin.id)||pin.id<=0||typeof pin.organizationId!=='string'||!pin.organizationId||pin.organizationId.length>80||isMcpDemo(pin)||
    typeof consent!=='string'||!consent||!Array.isArray(clients)||!clients.length||!hash.safeParse(release).success) deny()
  return digest([issuer,pin.organizationId,pin.id,clients,consent,release])
}

export function syntheticPilot(config,transport,privateKey,authorityKey,bundle) {
  const scope=pilotScope(config), {pin,clients,issuer,consent,release}=structuredClone(config)
  const frozen=summaryOutput.parse(bundle)
  if(digest(['synthetic',pin.organizationId,frozen])!==release) deny()
  async function check(phase,client,handle,binding,version=null) {
    let timer
    try {
      if(!clients.includes(client)||isMcpDemo(pin)) deny()
      const body=request.parse({scope,nonce:nonce(),time:Date.now(),phase,client,handle,binding,version})
      const packet=await Promise.race([transport(seal(body,privateKey)),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),3000)})])
      const result=read(packet,authorityKey,response)
      if(result.challenge!==digest(body)||Date.now()-body.time>3000) deny()
      return {id:pin.id,organizationId:pin.organizationId,sessionVersion:result.version}
    } catch {deny()} finally {clearTimeout(timer)}
  }
  return Object.freeze({
    syntheticOnly:true,issuer,consent,pin:Object.freeze(pin),
    login:(ticket,uid,client,post)=>check(post?'approve':'view',client,ticket,digest(uid)),
    async grant(row,client) {
      if(!row||row.revoked!==false||row.organization!==pin.organizationId||row.actor!==pin.id||
         row.client!==client||!row.id) deny()
      const current=await check('grant',client,digest(row.id),digest([row.id,row.session,client]),row.session)
      if(current.sessionVersion!==row.session) deny()
    },
    catalog:()=>ANALYTICS_CATALOG,
    query(_principal,{month,metric}){
      if(month!==frozen.month||metric!=='summary') deny()
      return structuredClone(frozen)
    },
  })
}
