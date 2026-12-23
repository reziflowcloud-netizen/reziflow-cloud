import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,createHmac,randomBytes} from 'node:crypto'
import {unambiguousDatabaseUrl} from '../src/lib/mcp/databaseUrlPolicy.mjs'
import {verifyIsolatedPilotProxy} from '../src/lib/mcp/isolatedPilotProxy.ts'
import {canonicalGatewayPath} from './fixtures/local-tls-gateway.mjs'
import {isolatedPilotAuthConfig} from '../src/lib/mcp/isolatedPilotAuth.ts'
import {isolatedPilotRequestAllowed,ISOLATED_PILOT_MODE} from '../src/lib/mcp/isolatedPilotPolicy.ts'

test('isolated auth mode is OFF normally and requires a pinned strict loopback URL',()=>{
  assert.equal(isolatedPilotAuthConfig({}),null)
  const root=mkdtempSync(join(tmpdir(),'lh-public-ca-unit-'))
  try{
    const ca=join(root,'ca.crt'),bytes='PUBLIC UNIT FIXTURE ONLY'
    writeFileSync(ca,bytes)
    const role='lh_web_auth_qa_'+'a'.repeat(32),url=new URL('postgresql://'+role+':synthetic-public-unit@127.0.0.1:55499/analytics_qa')
    for(const [k,v] of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:ca}))url.searchParams.set(k,v)
    const env={MCP_ISOLATED_PILOT_MODE:ISOLATED_PILOT_MODE,MCP_DATA_MODE:'synthetic',DATABASE_URL:'postgresql://synthetic@127.0.0.1:1/never_connect',MCP_AUTH_DATABASE_URL:url.href,MCP_AUTH_ROLE:role,MCP_AUTH_CA_SHA256:createHash('sha256').update(bytes).digest('hex')}
    assert.equal(new URL(isolatedPilotAuthConfig(env).url).searchParams.get('connection_limit'),'2')
    for(const change of [{VERCEL:'1'},{MCP_DATA_MODE:'production'},{DATABASE_URL:url.href},{MCP_AUTH_ROLE:'postgres'},{MCP_AUTH_CA_SHA256:'0'.repeat(64)},{MCP_ISOLATED_PILOT_MODE:'true'},{DEBUG:'true'}])assert.throws(()=>isolatedPilotAuthConfig({...env,...change}),/CONFIGURATION_REFUSED/)
    for(const [k,v] of [['sslmode','disable'],['sslaccept','accept_invalid_certs'],['sslcert',ca],['connection_limit','10']]){
      const duplicate=new URL(url);duplicate.searchParams.append(k,v);if(k==='connection_limit')duplicate.searchParams.append(k,'2')
      assert.throws(()=>isolatedPilotAuthConfig({...env,MCP_AUTH_DATABASE_URL:duplicate.href}),/CONFIGURATION_REFUSED/)
    }
    for(const mutate of [u=>u.hostname='example.invalid',u=>u.port='5432',u=>u.pathname='/production',u=>u.searchParams.set('sslmode','disable'),u=>u.searchParams.set('sslaccept','accept_invalid_certs'),u=>u.searchParams.set('options','-c role=postgres')]){
      const bad=new URL(url);mutate(bad)
      assert.throws(()=>isolatedPilotAuthConfig({...env,MCP_AUTH_DATABASE_URL:bad.href}),/CONFIGURATION_REFUSED/)
    }
  }finally{rmSync(root,{recursive:true})}
})

test('isolated request policy allows only loopback authentication, controls and protocol',()=>{
  for(const path of ['/login','/api/auth/me','/api/auth/logout','/settings','/settings/ai-connections','/api/mcp-connections','/api/legalhub/mcp','/api/legalhub/consent/abc'])assert.equal(isolatedPilotRequestAllowed(ISOLATED_PILOT_MODE,'127.0.0.1',path),true)
  for(const path of ['/dashboard','/api/clients','/api/auth/register','/api/internal/notifications','/api/webhooks/meta/lead-ads','/api/mcp-connections/extra','/settings/employees'])assert.equal(isolatedPilotRequestAllowed(ISOLATED_PILOT_MODE,'127.0.0.1',path),false)
  assert.equal(isolatedPilotRequestAllowed(undefined,'example.invalid','/dashboard'),null)
  assert.equal(isolatedPilotRequestAllowed(ISOLATED_PILOT_MODE,'example.invalid','/login'),false)
})

test('reader and private database policy rejects ambiguous TLS and pool options',()=>{
  const base='postgresql://public-unit@127.0.0.1:55499/fixture?sslmode=require&sslaccept=strict&sslcert=public.pem'
  assert.equal(unambiguousDatabaseUrl(base).searchParams.get('sslaccept'),'strict')
  for(const suffix of ['&sslmode=disable','&sslaccept=accept_invalid_certs','&sslcert=other.pem','&connection_limit=1&connection_limit=99'])assert.throws(()=>unambiguousDatabaseUrl(base+suffix),/URL_REFUSED/)
})

test('local HTTPS proxy proof binds exact method, host, path, freshness and forwarding',async()=>{
  const secret=randomBytes(48).toString('base64url'),host='127.0.0.1:3144',stamp=String(Date.now()),path='/api/auth/login',method='POST'
  const env={MCP_ISOLATED_PILOT_TLS:'true',MCP_ISOLATED_PILOT_MODE:'loopback-synthetic-v1',MCP_DATA_MODE:'synthetic',MCP_LOCAL_TLS_PROXY_SECRET:secret,MCP_LOCAL_TLS_PROXY_HOST:host}
  const proof=createHmac('sha256',secret).update([method,path,host,stamp].join('\n')).digest('base64url')
  const verify=(change={},m=method,p=path,h=host,s=stamp,signature=proof,proto='https',forwarded=host)=>verifyIsolatedPilotProxy({...env,...change},m,p,h,signature,s,proto,forwarded)
  assert.equal(await verify(),true)
  for(const change of [{VERCEL:'1'},{MCP_DATA_MODE:'production'},{MCP_ISOLATED_PILOT_TLS:undefined},{MCP_LOCAL_TLS_PROXY_SECRET:randomBytes(48).toString('base64url')}])assert.equal(await verify(change),false)
  assert.equal(await verify({},'GET'),false)
  assert.equal(await verify({},method,'/api/clients'),false)
  assert.equal(await verify({},method,path,'evil.invalid'),false)
  assert.equal(await verify({},method,path,host,String(Date.now()-10000)),false)
  assert.equal(await verify({},method,path,host,stamp,'x'.repeat(43)),false)
  assert.equal(await verify({},method,path,host,stamp,proof,'http'),false)
  assert.equal(await verify({},method,path,host,stamp,proof,'https','evil.invalid'),false)
})

test('gateway signs and forwards one canonical local path',()=>{
  const host='127.0.0.1:3144'
  assert.equal(canonicalGatewayPath('/api/../login?x=a%20b',host),'/login?x=a%20b')
  for(const path of ['//evil.invalid','/\\evil.invalid','https://evil.invalid','/%2f%2fevil.invalid','/%5cevil.invalid'])assert.equal(canonicalGatewayPath(path,host),null)
})
