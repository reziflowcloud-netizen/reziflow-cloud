import {hostedProfileConfig} from './hostedProfile.mjs'
import {createHash} from 'node:crypto'
import {z} from 'zod'
import {unambiguousDatabaseUrl} from './databaseUrlPolicy.mjs'
const role=z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,62}$/),digest=z.string().regex(/^[a-f0-9]{64}$/)
const client=z.strictObject({client_id:z.string().min(8).max(128),redirect_uris:z.array(z.url()).min(1).max(3),response_types:z.tuple([z.literal('code')]),grant_types:z.tuple([z.literal('authorization_code'),z.literal('refresh_token')]),token_endpoint_auth_method:z.literal('none')})
const manifestSchema=z.strictObject({version:z.literal(1),issuer:z.url(),projectId:z.literal('prj_gMUViebCat7Kp7c9WuvMZiiCNQFe'),crmBinding:digest,privateBinding:digest,crmRole:role,privateRole:role,pilots:z.array(z.strictObject({organization:z.string().min(1).max(80),consentActorId:z.number().int().positive(),consentReference:z.string().min(8).max(128),releaseHash:digest})).min(1).max(5),clients:z.array(client).length(2)})
export const providerCallbacks = Object.freeze({
  ChatGPT: 'https://chatgpt.com/connector_platform_oauth_redirect',
  Claude: 'https://claude.ai/api/mcp/auth_callback',
})

// Reuse the production shape without opening a DB or reading private keys.
export function parseHostedManifest(raw) {
  const manifest = manifestSchema.parse(JSON.parse(raw))
  if (manifest.issuer !== 'https://legalhubcrm.com/api/legalhub' ||
      manifest.crmBinding === manifest.privateBinding ||
      manifest.crmRole === manifest.privateRole ||
      new Set(manifest.pilots.map(p => p.organization)).size !== manifest.pilots.length ||
      new Set(manifest.clients.map(c => c.client_id)).size !== 2) throw Error('MCP_MANIFEST_REFUSED')
  for (const uri of Object.values(providerCallbacks)) {
    if (!manifest.clients.some(c => c.redirect_uris.length === 1 && c.redirect_uris[0] === uri))
      throw Error('MCP_CALLBACK_PAIR_REQUIRED')
  }
  return manifest
}
export const databaseBinding=raw=>{const u=new URL(raw);return createHash('sha256').update([u.hostname,u.port||'5432',u.pathname,decodeURIComponent(u.username)].join('|')).digest('hex')}
const local=(raw,name)=>{const u=new URL(raw);return Boolean(u.hostname==='127.0.0.1'&&u.port&&u.port!=='5432'&&u.pathname==='/'+name)}
export function mcpHostingConfig(env=process.env){
  const profile=hostedProfileConfig(env)
  if(profile)return profile.enabled?profile:null
  if(env.MCP_ENABLED!=='true'||env.MCP_HOSTING_MODE!=='vercel')return null
  try{
    if(env.DEBUG||env.RUST_LOG||env.PRISMA_QUERY_ENGINE_LOG_LEVEL)throw Error('verbose logging')
    const raw=env.MCP_DEPLOYMENT_MANIFEST||''
    if(Buffer.byteLength(raw)>16384||createHash('sha256').update(raw).digest('hex')!==env.MCP_DEPLOYMENT_MANIFEST_SHA256)throw Error('manifest')
    const manifest=env.MCP_DATA_MODE==='production'?parseHostedManifest(raw):manifestSchema.parse(JSON.parse(raw)),crmUrl=env.MCP_ANALYTICS_DATABASE_URL,privateUrl=env.MCP_PRIVATE_DATABASE_URL
    if(!crmUrl||!privateUrl||databaseBinding(crmUrl)!==manifest.crmBinding||databaseBinding(privateUrl)!==manifest.privateBinding||manifest.crmBinding===manifest.privateBinding)throw Error('binding')
    if(manifest.crmRole===manifest.privateRole||new Set(manifest.pilots.map(p=>p.organization)).size!==manifest.pilots.length||new Set(manifest.clients.map(c=>c.client_id)).size!==2)throw Error('identity')
    for(const value of [crmUrl,privateUrl])unambiguousDatabaseUrl(value)
    const localQa=env.MCP_DATA_MODE==='synthetic'&&env.VERCEL!=='1'&&local(crmUrl,'analytics_qa')&&(local(privateUrl,'analytics_release_qa')||local(privateUrl,'hosting_private_qa'))
    const issuer=new URL(manifest.issuer),localTls=localQa&&env.MCP_ISOLATED_PILOT_TLS==='true'
    if(localQa){if(issuer.protocol!==(localTls?'https:':'http:')||issuer.hostname!=='127.0.0.1'||issuer.pathname!=='/api/legalhub'||issuer.search||issuer.hash||localTls&&(env.MCP_ISOLATED_PILOT_MODE!=='loopback-synthetic-v1'||env.MCP_LOCAL_TLS_PROXY_HOST!==issuer.host||!env.MCP_LOCAL_TLS_PROXY_SECRET||env.MCP_LOCAL_TLS_PROXY_SECRET.length<48))throw Error('issuer')}
    else{
      if(env.MCP_DATA_MODE!=='production'||env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.VERCEL_PROJECT_ID!==manifest.projectId||manifest.issuer!=='https://legalhubcrm.com/api/legalhub')throw Error('issuer')
      for(const value of [crmUrl,privateUrl]){const u=new URL(value);if(!['postgresql:','postgres:'].includes(u.protocol)||['127.0.0.1','localhost'].includes(u.hostname)||u.searchParams.get('sslmode')!=='require'||u.searchParams.get('sslaccept')!=='strict'||!u.searchParams.get('sslcert'))throw Error('TLS')}
    }
    if(manifest.clients.some(c=>c.redirect_uris.some(uri=>{const u=new URL(uri);return !(['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback'].includes(uri)||(localQa&&u.protocol===(localTls?'https:':'http:')&&u.hostname==='127.0.0.1'))})))throw Error('callbacks')
    const cookieKeys=JSON.parse(env.MCP_COOKIE_KEYS||'null'),jwks=JSON.parse(env.MCP_JWKS||'null'),privateKey=env.MCP_PRIVATE_KEY
    if(!Array.isArray(cookieKeys)||!cookieKeys.length||cookieKeys.length>3||cookieKeys.some(k=>typeof k!=='string'||k.length<32)||!jwks?.keys?.length||jwks.keys.length>3||jwks.keys.some(k=>k.kty!=='RSA'||k.alg!=='RS256'||typeof k.d!=='string'||typeof k.kid!=='string'||Buffer.from(k.n||'','base64url').length<256)||Buffer.from(privateKey||'','base64').length!==32||Buffer.from(privateKey,'base64').toString('base64')!==privateKey)throw Error('keys')
    if(env.MCP_ISOLATED_PILOT_TLS&&!localTls)throw Error('local TLS mode')
    return {hostedProfile:/** @type {false} */(false),testTransport:false,manifest,issuer:manifest.issuer,origin:issuer.origin,host:issuer.host,localQa,localTls,crmUrl,privateUrl,cookieKeys,jwks,privateKey}
  }catch{throw new Error('MCP_HOSTING_CONFIGURATION_REFUSED')}
}
export function hostedDiscovery(config){const issuer=config.issuer;return {issuer,authorization_response_iss_parameter_supported:true,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',revocation_endpoint:issuer+'/oauth/revoke',jwks_uri:issuer+'/jwks',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:['openid','analytics:read','offline_access']}}
export function hostedResource(config){return {resource:config.issuer+'/mcp',authorization_servers:[config.issuer],scopes_supported:['analytics:read'],bearer_methods_supported:['header']}}
