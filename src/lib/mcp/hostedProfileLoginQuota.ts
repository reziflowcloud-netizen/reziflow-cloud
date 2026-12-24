import {createHmac} from 'node:crypto'
import {hostedProfileConfig} from './hostedProfile.mjs'

// Both counters are durable/private and shared by every admitted revision.
// Scope contains no email, IP, token or identifier in clear text.
export async function hostedProfileLoginQuota(normalizedEmail:string){
  const profile=hostedProfileConfig()
  if(!profile)return
  const {mcpRuntime}=await import('./runtime')
  const {store}=await mcpRuntime()
  const key=createHmac('sha256',Buffer.from(profile.privateKey,'base64')).update('legalhub-hosted-password-quota-key-v1').digest(),binding=profile.profile.crm.targetHash+'|'+profile.profile.private.targetHash
  const scope=(purpose:string,value:string)=>'hosted-password:'+purpose+':'+createHmac('sha256',key).update(['legalhub-hosted-password-quota-v1',binding,purpose,value].join('\n')).digest('hex')
  await store.quota(scope('global','all'),30)
  await store.quota(scope('account',normalizedEmail),10)
}
