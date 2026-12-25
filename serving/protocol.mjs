import {createHash,randomBytes,sign,verify} from 'node:crypto'
import {z} from 'zod'
import {AnalyticsError,ANALYTICS_CATALOG} from '../src/lib/analytics/policy.ts'
import {createPublicKey} from 'node:crypto'
import {isMcpDemo} from '../src/lib/mcp/demoPolicy.ts'

export const nonce=()=>randomBytes(32).toString('hex')
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const deny=()=>{throw new AnalyticsError(403,'PILOT_REFUSED')}
const hash=z.string().regex(/^[0-9a-f]{64}$/)
export const request=z.strictObject({
  scope:hash, nonce:hash, time:z.number().int(), client:z.string().min(1).max(128),
  phase:z.enum(['view','approve','grant']), handle:hash, binding:hash, version:z.number().int().nonnegative().nullable(),
})
export const sessionRequest=z.strictObject({
  scope:hash,nonce:hash,time:z.number().int(),client:z.string().min(1).max(128),
  phase:z.enum(['check','approve']),binding:hash,version:z.number().int().nonnegative(),
  actor:z.number().int().positive(),organization:z.string().min(1).max(128),audience:z.string().url(),
})
const ticket=z.string().regex(/^[-_a-zA-Z0-9]{64,1800}$/)
export const sessionResponse=z.strictObject({
  challenge:hash,time:z.number().int(),pair:z.union([z.tuple([]),z.tuple([ticket,ticket])]),
})
const response=z.strictObject({challenge:hash,witness:hash.optional(),version:z.number().int().nonnegative(),time:z.number().int()})
export function seal(body,key) {
  const data=JSON.stringify(body)
  return JSON.stringify([data,sign(null,Buffer.from(data),key).toString('base64url')])
}
export function read(packet,key,schema,lifetime=3000) {
  if(typeof packet!=='string'||packet.length>4096) deny()
  const [data,signature]=z.tuple([z.string(),z.string()]).parse(JSON.parse(packet))
  if(!verify(null,Buffer.from(data),key,Buffer.from(signature,'base64url'))) deny()
  const value=schema.parse(JSON.parse(data))
  if(value.time>Date.now()+3000||Date.now()-value.time>lifetime) deny()
  return value
}
export function distinctKeys(signing,peer){
  if(signing.asymmetricKeyType!=='ed25519'||peer.asymmetricKeyType!=='ed25519'||createPublicKey(signing).equals(peer))deny()
}
export function decisionClient(config,transport,privateKey,authorityKey,witness,transition) {
  distinctKeys(privateKey,authorityKey)
  const scope=scopeOf(config), {pin,clients,issuer,consent}=structuredClone(config)
  async function check(phase,client,handle,binding,version=null) {
    let timer
    try {
      if(!clients.includes(client)||isMcpDemo(pin)) deny()
      const body=request.parse({scope,nonce:nonce(),time:Date.now(),phase,client,handle,binding,version})
      const packet=await Promise.race([transport(seal(body,privateKey)),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),3000)})])
      const result=read(packet,authorityKey,response)
      if((config.pilot&&(!witness||(witness!==result.witness&&!transition?.(result.witness))))||result.challenge!==digest(body)||Date.now()-body.time>3000) deny()
      return {id:pin.id,organizationId:pin.organizationId,sessionVersion:result.version}
    } catch {deny()} finally {clearTimeout(timer)}
  }
  const pending=new WeakMap()
  return Object.freeze({
    async consumeApproval(tx,principal,client){
      const approval=pending.get(principal)
      if(!approval||approval.client!==client||Date.now()-approval.time>90000)deny()
      const key=digest([scope,client,approval.binding])
      const count=await tx.$executeRaw`INSERT INTO mcp_private."Artifact" (model,key,value,expires)
        VALUES ('NativeOnceV1',${key},'spent',statement_timestamp()+interval '1 hour')
        ON CONFLICT DO NOTHING`
      if(count!==1)deny()
      pending.delete(principal)
    },
    syntheticOnly:true,issuer,consent,pin:Object.freeze(pin),
    async login(ticket,uid,client,post){
      const phase=post?'approve':'view',binding=digest(uid)
      if(!config.pilot)return check(phase,client,ticket,binding)
      if(typeof ticket!=='string'||!/^[-_a-zA-Z0-9]{64,1800}$/.test(ticket))deny()
      const approval=read(Buffer.from(ticket,'base64url').toString('utf8'),authorityKey,request,90000)
      if(approval.scope!==scope||approval.client!==client||approval.binding!==binding||
        approval.phase!==phase||approval.version===null)deny()
      const principal=await check(phase,client,digest(ticket),binding,approval.version)
      if(principal.sessionVersion!==approval.version)deny()
      if(post)pending.set(principal,approval)
      return principal
    },
    async grant(row,client) {
      if(!row||row.revoked!==false||row.organization!==pin.organizationId||row.actor!==pin.id||
         row.client!==client||!row.id) deny()
      const current=await check('grant',client,digest(row.id),digest([row.id,row.session,client]),row.session)
      if(current.sessionVersion!==row.session) deny()
    },
    catalog:()=>ANALYTICS_CATALOG,
  })
}
export function scopeOf(c){
  const {issuer,crmOrigin,pin,clients,callbacks,release,consent}=c
  const m=new URL(issuer),a=new URL(crmOrigin)
  if(c.enabled!==true||m.protocol!=='https:'||a.protocol!=='https:'||
     m.origin+'/api/legalhub'!==issuer||a.origin!==crmOrigin||m.hostname===a.hostname||
     !Number.isSafeInteger(pin.id)||pin.id<=0||!pin.organizationId||isMcpDemo(pin)||
     !clients.length||clients.length!==callbacks.length||new Set(clients).size!==clients.length||
     !hash.safeParse(release).success||!consent)deny()
  callbacks.forEach(uri=>{
    const u=new URL(uri)
    if(u.protocol!=='https:'||u.username||u.password||u.hash||u.href!==uri)deny()
  })
  if(c.pilot!==undefined&&(c.pilot!=='TestRezidents'||clients.length!==2||new Set(callbacks).size!==2))deny()
  if(c.pilot){
    const authority=new URL(c.authorityOrigin)
    if(authority.protocol!=='https:'||authority.origin!==c.authorityOrigin||
      [m.origin,a.origin].includes(authority.origin))deny()
  }
  return digest([...(c.pilot?[c.identity]:[]),c.pilot??'bridge-v1',issuer,issuer+'/mcp',
    ...(c.pilot?[c.authorityOrigin+'/decision',crmOrigin]:[crmOrigin+'/decision']),pin.organizationId,pin.id,clients,callbacks,consent,release])
}

export function trusted(req,origin){
  const h=req.headers
  if(h.host!==new URL(origin).host||h['x-forwarded-host']&&h['x-forwarded-host']!==h.host)return false
  if(process.env.VERCEL!=='1')return !h.forwarded&&req.socket.encrypted===true&&!h['x-forwarded-proto']
  if(h['x-forwarded-proto']!=='https'||h['x-forwarded-host']!==h.host)return false
  // Vercel also supplies RFC 7239 metadata. Never use it to derive the canonical origin.
  if(h.forwarded===undefined)return true
  if(typeof h.forwarded!=='string'||h.forwarded.length>1024||h.forwarded.includes(','))return false
  const fields=new Map()
  for(const entry of h.forwarded.split(';')){
    const match=/^([a-z]+)=([^\s;,]+)$/.exec(entry)
    if(!match||fields.has(match[1])||!['for','host','proto','sig','exp'].includes(match[1]))return false
    fields.set(match[1],match[2])
  }
  return fields.has('for')&&fields.get('host')===h.host&&fields.get('proto')==='https'
}
