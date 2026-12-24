import packagedBuildIdentity from './generatedBuildIdentity.mjs'
import {applicationBuildIdentityDocument} from './applicationBuildIdentity.mjs'
import {installationCredentialScopeDocument,resolveHostedInstallation} from './hostedInstallation.mjs'

// Dedicated hosted profile ingress. No Node-only imports: middleware runs at the edge.
export const HOSTED_PROFILE_MODE='dedicated-readonly-v1'
type Env=Record<string,string|undefined>
export type HostedIngress={kind:'vercel';projectId:string;environment:'preview'|'production';deploymentId:string}
export function parseHostedIngress(raw:unknown):HostedIngress{
  const value=raw as Record<string,unknown>
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='deploymentId,environment,kind,projectId'||value.kind!=='vercel'||!['preview','production'].includes(String(value.environment))||!/^prj_[A-Za-z0-9]{8,80}$/.test(String(value.projectId))||!/^dpl_[A-Za-z0-9]{8,100}$/.test(String(value.deploymentId)))throw Error('MCP_HOSTED_INGRESS_REFUSED')
  return value as HostedIngress
}
export function canonicalHostedPath(raw:string,origin:string){
  if(!raw?.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||/[\u0000-\u0020\u007f]/.test(raw)||/%(?:2f|5c)/i.test(raw.split('?')[0]))return null
  try{const parsed=new URL(raw,origin);return parsed.origin===origin&&parsed.pathname+parsed.search===raw?raw:null}catch{return null}
}
export function hostedProfileRequestAllowed(path:string){
  return ['/login','/settings','/settings/ai-connections','/api/auth/login','/api/auth/me','/api/auth/logout','/api/mcp-connections','/.well-known/oauth-authorization-server/api/legalhub','/.well-known/oauth-protected-resource/api/legalhub/mcp'].includes(path)||path==='/api/legalhub'||path.startsWith('/api/legalhub/')
}
export async function hostedProfileEdgeConfig(env:Env=process.env,buildIdentity=packagedBuildIdentity){
  if(!env.MCP_HOSTED_PROFILE_MODE)return null
  try{
    if(env.MCP_HOSTED_PROFILE_MODE!==HOSTED_PROFILE_MODE||env.MCP_ISOLATED_PILOT_MODE||env.MCP_ISOLATED_PILOT_TLS||!env.MCP_HOSTED_INGRESS_KEY||env.MCP_HOSTED_INGRESS_KEY.length<48)throw Error()
    const raw=env.MCP_HOSTED_PROFILE||'',digest=env.MCP_HOSTED_PROFILE_SHA256||''
    if(new TextEncoder().encode(raw).length>32768||!/^[a-f0-9]{64}$/.test(digest))throw Error()
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('')
    if(actual!==digest)throw Error()
    let profile=JSON.parse(raw)
    if(profile.version===4){
      if(env.MCP_HOSTED_TEST_TRANSPORT_SECRET)throw Error()
      const built=applicationBuildIdentityDocument(buildIdentity,env,digest)
      const builtHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(built.json))),x=>x.toString(16).padStart(2,'0')).join('')
      if(builtHash!==built.sha256)throw Error()
      const scopeHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(installationCredentialScopeDocument(profile)))),x=>x.toString(16).padStart(2,'0')).join('')
      if(scopeHash!==profile.capacity.credentialScopeSha256)throw Error()
      profile=resolveHostedInstallation(profile,built)
    }
    const ingress=parseHostedIngress(profile.ingress),issuer=new URL(profile.issuer)
    if(![2,3,4].includes(profile.version)||issuer.protocol!=='https:'||issuer.username||issuer.password||issuer.pathname!=='/api/legalhub'||issuer.search||issuer.hash||issuer.href!==profile.issuer||profile.projectId!==ingress.projectId||profile.deploymentId!==ingress.deploymentId||profile.environment!==ingress.environment)throw Error()
    const testTransport=Boolean(env.MCP_HOSTED_TEST_TRANSPORT_SECRET)
    if(testTransport){
      if(env.VERCEL||env.MCP_DATA_MODE!=='synthetic'||env.MCP_HOSTED_TEST_TRANSPORT_SECRET!.length<48||!env.MCP_HOSTED_TEST_ROOT||issuer.hostname!=='127.0.0.1'||Number(issuer.port)<=1024)throw Error()
    }else{
      const built=applicationBuildIdentityDocument(buildIdentity,env,digest)
      const builtHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(built.json))),x=>x.toString(16).padStart(2,'0')).join('')
      if(builtHash!==built.sha256)throw Error()
      if(env.MCP_DATA_MODE!=='production'||env.VERCEL!=='1'||env.VERCEL_PROJECT_ID!==ingress.projectId||env.VERCEL_DEPLOYMENT_ID!==ingress.deploymentId||env.VERCEL_ENV!==ingress.environment||['127.0.0.1','localhost','[::1]'].includes(issuer.hostname)||!issuer.hostname.includes('.'))throw Error()
    }
    return {profile,ingress,issuer:issuer.href,origin:issuer.origin,host:issuer.host,digest,testTransport}
  }catch{throw Error('MCP_HOSTED_INGRESS_REFUSED')}
}
type EdgeConfig=NonNullable<Awaited<ReturnType<typeof hostedProfileEdgeConfig>>>
const encode=(value:string)=>new TextEncoder().encode(value)
function proofPayload(config:EdgeConfig,method:string,path:string,stamp:string,purpose:string){return [purpose,config.digest,config.ingress.deploymentId,method,path,config.host,stamp].join('\n')}
async function hmac(secret:string,value:string){
  const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,encode(value)))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
async function verify(secret:string,value:string,proof:string){
  if(!/^[-A-Za-z0-9_]{43}$/.test(proof))return false
  try{
    const key=await crypto.subtle.importKey('raw',encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
    return await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(proof.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),encode(value))
  }catch{return false}
}
const fresh=(stamp:string)=>/^\d{13}$/.test(stamp)&&Math.abs(Date.now()-Number(stamp))<=5000
export async function verifyHostedProfileIngress(config:EdgeConfig,env:Env,method:string,path:string,host:string,forwardedHost:string,proto:string,proof='',stamp=''){
  if(canonicalHostedPath(path,config.origin)!==path||host!==config.host||forwardedHost!==config.host||proto!=='https')return false
  if(!config.testTransport)return env.VERCEL==='1'&&env.VERCEL_PROJECT_ID===config.ingress.projectId&&env.VERCEL_DEPLOYMENT_ID===config.ingress.deploymentId&&env.VERCEL_ENV===config.ingress.environment
  return !env.VERCEL&&env.MCP_DATA_MODE==='synthetic'&&fresh(stamp)&&await verify(env.MCP_HOSTED_TEST_TRANSPORT_SECRET||'',proofPayload(config,method,path,stamp,'test-transport'),proof)
}
export async function hostedProfileRequestHeaders(config:EdgeConfig,env:Env,method:string,path:string,requestHeaders:Headers){
  const headers=new Headers(requestHeaders)
  for(const name of [...headers.keys()])if(name==='forwarded'||name.startsWith('x-legalhub-')||name.startsWith('x-forwarded-'))headers.delete(name)
  const stamp=String(Date.now())
  headers.set('host',config.host);headers.set('x-forwarded-host',config.host);headers.set('x-forwarded-proto','https')
  headers.set('x-legalhub-hosted-method',method);headers.set('x-legalhub-hosted-path',path)
  headers.set('x-legalhub-hosted-stamp',stamp)
  headers.set('x-legalhub-hosted-proof',await hmac(env.MCP_HOSTED_INGRESS_KEY!,proofPayload(config,method,path,stamp,'node-ingress')))
  return headers
}
export async function verifyHostedProfileNodeProof(config:EdgeConfig,env:Env,method:string,path:string,host:string,proof:string,stamp:string){
  return canonicalHostedPath(path,config.origin)===path&&host===config.host&&fresh(stamp)&&Boolean(env.MCP_HOSTED_INGRESS_KEY)&&await verify(env.MCP_HOSTED_INGRESS_KEY!,proofPayload(config,method,path,stamp,'node-ingress'),proof)
}
