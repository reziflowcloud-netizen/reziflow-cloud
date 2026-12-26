import {createPrivateKey,createPublicKey,verify,sign} from 'node:crypto'
import {z} from 'zod'
import {read,seal,deny,digest,nonce,distinctKeys,scopeOf} from './protocol.mjs'
import {principal,commands} from '../current/contract.mjs'

export const clients=new Map([['legalhub-organizations-chatgpt','ChatGPT'],['legalhub-organizations-claude','Claude']])
// New ChatGPT plugins use the shared callback. Keep the signed app-specific
// redirect and never extend Claude, local profiles or the legacy issuer.
export function tenantRedirects(clientId,callback){
  if(clientId==='legalhub-organizations-chatgpt'&&callback==='https://chatgpt.com/connector/oauth/OLl3lxCaCKXz'){
    return [callback,'https://chatgpt.com/connector_platform_oauth_redirect']
  }
  return [callback]
}
export const prefix='/api/legalhub/organizations'
export const route='/api/tenant-bridge'
export const uid=z.string().regex(/^[-_A-Za-z0-9]{20,128}$/)
export const client=z.enum([...clients.keys()])
const hash=z.string().regex(/^[0-9a-f]{64}$/)
const org=z.string().regex(/^[-_A-Za-z0-9]{1,128}$/)
export const identity=z.strictObject({organizationId:org,id:z.number().int().positive()})
export const admission=identity.extend({reference:z.string().regex(/^[a-zA-Z0-9._:-]{8,128}$/)})
export const signedAdmission=admission.extend({signature:z.string().regex(/^[-_A-Za-z0-9]{86}$/)})
export const management=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('status'),organizationId:org}),
  z.strictObject({action:z.literal('admission'),pin:signedAdmission,enabled:z.boolean()}),
  z.strictObject({action:z.literal('issue'),actor:principal,client,uid}),
  z.strictObject({action:z.literal('controls'),actor:principal,token:hash,change:z.strictObject({
    client,csrf:hash,mode:z.enum(['off','current','reports'])}).nullable()})
])
export const decision=z.strictObject({actor:principal,pin:signedAdmission,
  cmd:z.union([commands,z.strictObject({action:z.literal('snapshot')})])})
const proof=z.strictObject({challenge:hash,time:z.number().int(),payload:hash})
export const issuer=c=>c.issuer+'/organizations'
export function credentials(c,signing,access){
  if(access?.enabled!==true||c.pilot!=='TestRezidents'||!c.enabled)deny()
  const key=createPrivateKey(signing),peer=createPublicKey(access.peer)
  distinctKeys(key,peer)
  if(peer.export({format:'pem',type:'spki'})!==access.peer)deny()
  const scope=digest(['organizations.v1',scopeOf(c),issuer(c)])
  const pinBytes=p=>Buffer.from(JSON.stringify([scope,p.organizationId,p.id,p.reference]))
  return {scope,key,peer,
    signPin:p=>({...admission.parse(p),signature:sign(null,pinBytes(p),key).toString('base64url')}),
    checkPin(p,k=peer){
      signedAdmission.parse(p)
      if(p.organizationId===c.pin.organizationId||p.id===c.pin.id||
        !verify(null,pinBytes(p),k,Buffer.from(p.signature,'base64url')))deny()
      return p
    }}
}
export function unpack(raw,keys,audience,schema){
  const q=read(raw,keys.peer,z.strictObject({scope:hash,time:z.number().int(),audience:z.string(),nonce:hash,data:schema}),10000)
  if(q.scope!==keys.scope||q.audience!==audience)deny()
  return q
}
export function reply(keys,q,payload){
  return JSON.stringify([payload,seal({challenge:digest(q),time:Date.now(),payload:digest(payload)},keys.key)])
}
export async function exchange(keys,audience,data){
  const q={scope:keys.scope,time:Date.now(),audience,nonce:nonce(),data}
  const r=await fetch(audience,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    body:seal(q,keys.key),signal:AbortSignal.timeout(10500)})
  if(!r.ok||!r.body) deny()
  let n=0
  const parts=[]
  for await(const part of r.body){if((n+=part.byteLength)>131072)deny();parts.push(part)}
  const [value,sig]=z.tuple([z.unknown(),z.string()]).parse(JSON.parse(Buffer.concat(parts).toString('utf8')))
  const result=read(sig,keys.peer,proof,10000)
  if(result.challenge!==digest(q)||result.payload!==digest(value)||Date.now()-q.time>12000)deny()
  return value
}
