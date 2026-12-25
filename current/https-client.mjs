import {z} from 'zod'
import {nonce,digest,seal,read,deny,scopeOf,distinctKeys} from '../serving/protocol.mjs'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
import {principal,commands,queryResult,pageResult} from './contract.mjs'

const hash=z.string().regex(/^[a-f0-9]{64}$/)
export const requestSchema=z.strictObject({
  audience:z.url(),scope:hash,nonce:hash,time:z.number().int(),actor:principal,cmd:commands,
})
const proof=z.strictObject({challenge:hash,payload:hash,time:z.number().int()})
const reply=z.tuple([z.unknown(),z.string()])
export const responseLimit=131072
export const refused=z.strictObject({error:z.enum(['STALE_SELECTION','CRM_DETAIL_NARROW_FILTERS'])})
export const output={authorize:z.literal(true),query:queryResult,records:pageResult}

export function createRemoteReader(config,signing,authority){
  distinctKeys(signing,authority)
  const {pin,authorityOrigin,pilot}=structuredClone(config)
  if(pilot!=='TestRezidents')deny()
  const scope=scopeOf(config),audience=authorityOrigin+'/current'
  return async(actor,cmd)=>{
    try{
      const body=requestSchema.parse({audience,scope,nonce:nonce(),time:Date.now(),actor,cmd})
      if(body.actor.id!==pin.id||body.actor.organizationId!==pin.organizationId)deny()
      const res=await fetch(audience,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
        signal:AbortSignal.timeout(11500),body:seal(body,signing)})
      if(!res.ok||!res.body)deny()
      const chunks=[]
      let size=0
      for await(const part of res.body){
        if((size+=part.byteLength)>responseLimit)deny()
        chunks.push(part)
      }
      const [value,sig]=reply.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      const witness=read(sig,authority,proof)
      if(witness.challenge!==digest(body)||witness.payload!==digest(value)||Date.now()-body.time>12000)deny()
      const failure=refused.safeParse(value)
      if(failure.success)throw new AnalyticsError(failure.data.error==='STALE_SELECTION'?409:422,failure.data.error)
      return output[body.cmd.action].parse(value)
    }catch(error){
      if(error instanceof AnalyticsError)throw error
      deny()
    }
  }
}
