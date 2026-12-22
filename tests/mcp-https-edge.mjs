// Linux CI only. No DNS, external HTTP targets, credentials, or live Vercel instance.
// The hostname is only SNI, Host and an expected value. Both sockets use 127.0.0.1.
import assert from 'node:assert/strict'
import {randomBytes, generateKeyPairSync, createHash} from 'node:crypto'
import {mkdtempSync, readFileSync, rmSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync, spawn} from 'node:child_process'
import {once} from 'node:events'
import http from 'node:http'
import https from 'node:https'
import {setTimeout as delay} from 'node:timers/promises'
import {databaseBinding, mcpHostingConfig} from '../src/lib/mcp/hostingConfig.mjs'

assert.equal(process.platform,'linux')
assert.equal(process.env.GITHUB_ACTIONS,'true')
assert.equal(process.env.DATABASE_URL,'postgresql://synthetic@127.0.0.1:1/never_connect')
assert.equal(readdirSync('.').some(n=>/^\.env(?:\.local|\.production(?:\.local)?)?$/.test(n)),false)
const loopback='127.0.0.1', port=3137, host='legalhubcrm.com', issuer='https://'+host+'/api/legalhub'
const authPath='/.well-known/oauth-authorization-server/api/legalhub'
const resourcePath='/.well-known/oauth-protected-resource/api/legalhub/mcp'
const apiPath='/api/legalhub/mcp'
const privateDir=mkdtempSync(join(tmpdir(),'lh-synthetic-ingress-'))
const cert=join(privateDir,'cert.pem'), key=join(privateDir,'key.pem')
const secret=()=>randomBytes(48).toString('base64url')
const digest=s=>createHash('sha256').update(s).digest('hex')
const bindManifest=m=>{
  const raw=JSON.stringify(m)
  return {MCP_DEPLOYMENT_MANIFEST:raw,MCP_DEPLOYMENT_MANIFEST_SHA256:digest(raw)}
}
const db=role=>'postgresql://'+role+'@'+role+'.invalid:1/fake?sslmode=require&sslaccept=strict&sslcert=unused.pem'
const crmRole='qa_reader', privateRole='qa_private'
const callbacks=['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback']
const fixture={version:1,projectId:'prj_gMUViebCat7Kp7c9WuvMZiiCNQFe',issuer,crmRole,privateRole,
  crmBinding:databaseBinding(db(crmRole)),privateBinding:databaseBinding(db(privateRole)),
  pilots:[{organization:'qa-synthetic',consentActorId:101,consentReference:'synthetic-consent',releaseHash:digest('qa')}],
  clients:callbacks.map((uri,i)=>({client_id:'qa-public-'+i,redirect_uris:[uri],response_types:['code'],
    grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))}
const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
const env={PATH:process.env.PATH,HOME:privateDir,NEXT_TELEMETRY_DISABLED:'1',NODE_ENV:'production',
  DATABASE_URL:process.env.DATABASE_URL,JWT_SECRET:secret(),
  VERCEL:'1',VERCEL_ENV:'production',VERCEL_PROJECT_ID:fixture.projectId,
  MCP_HOSTING_MODE:'vercel',MCP_ENABLED:'true',MCP_DATA_MODE:'production',
  MCP_ANALYTICS_DATABASE_URL:db(crmRole),MCP_PRIVATE_DATABASE_URL:db(privateRole),
  MCP_COOKIE_KEYS:JSON.stringify([secret()]),MCP_JWKS:JSON.stringify({keys:[{...jwk,alg:'RS256',kid:'ephemeral'}]}),
  MCP_PRIVATE_KEY:randomBytes(32).toString('base64'),...bindManifest(fixture)}
let app, edge
try {
  assert.equal(mcpHostingConfig(env).localQa,false)
  assert.equal(mcpHostingConfig({...env,MCP_ENABLED:'false'}),null)
  for(const delta of [{VERCEL_ENV:'preview'},{VERCEL_PROJECT_ID:'other'}, {MCP_DATA_MODE:'synthetic'},
    bindManifest({...fixture,issuer:issuer.replace('https:','http:')}),
    bindManifest({...fixture,issuer:issuer.replace(host,'example.invalid')}),
    bindManifest({...fixture,clients:fixture.clients.map(c=>({...c,redirect_uris:['https://example.invalid/']}))}),
    {MCP_ANALYTICS_DATABASE_URL:db(crmRole).replace('sslaccept=strict','sslaccept=invalid')},
    {MCP_PRIVATE_DATABASE_URL:db(privateRole).replace('sslmode=require','sslmode=disable')}])
    assert.throws(()=>mcpHostingConfig({...env,...delta}),/MCP_HOSTING_CONFIGURATION_REFUSED/)

  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+host,
    '-addext','subjectAltName=DNS:'+host,'-keyout',key,'-out',cert],{stdio:'ignore'})
  const ca=readFileSync(cert)
  app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname',loopback,'--port',String(port)],{env,stdio:'ignore'})
  let ready=false
  for(let n=0;n<100;n++){
    if(app.exitCode!==null)break
    try{if((await fetch('http://'+loopback+':'+port+'/login',{redirect:'manual'})).status===200){ready=true;break}}catch{}
    await delay(200)
  }
  assert.ok(ready && app.exitCode===null,'Built local app did not start')
  edge=https.createServer({key:readFileSync(key),cert:ca,minVersion:'TLSv1.2'},(req,res)=>{
    const target=new URL(req.url,'https://'+host)
    if(![authPath,resourcePath,apiPath].includes(target.pathname)){res.writeHead(404).end();return}
    const headers={host,'x-forwarded-host':host,'x-forwarded-proto':'https'}
    // Negative cases model a misconfigured edge. Never forward a valid API
    // request to this fixture. Valid API traffic uses the separate DB suite.
    if(target.pathname===apiPath){
      switch(target.search){
        case '?wrong-host':headers.host='other.invalid';break
        case '?wrong-proxy':headers['x-forwarded-host']='other.invalid';break
        case '?plain':headers['x-forwarded-proto']='http';break
        default:res.writeHead(400).end();return
      }
    }
    const upstream=http.request({hostname:loopback,port,path:target.pathname,headers,agent:false},response=>{
      res.writeHead(response.statusCode,response.headers)
      response.pipe(res)
    })
    upstream.on('error',()=>res.writeHead(502).end())
    upstream.end()
  })
  edge.listen(0,loopback)
  await once(edge,'listening')
  function get(path,servername=host,trust=ca){
    return new Promise((resolve,reject)=>{
      const req=https.get({hostname:loopback,port:edge.address().port,path,headers:{host},servername,
        agent:false,rejectUnauthorized:true,ca:trust,timeout:10000},response=>{
        assert.equal(response.socket.authorized,true)
        assert.equal(response.socket.remoteAddress,loopback)
        let body=''
        response.setEncoding('utf8')
        response.on('data',s=>{body+=s})
        response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body}))
      })
      req.on('timeout',()=>req.destroy(new Error('LOCAL_TIMEOUT')))
      req.on('error',reject)
    })
  }
  await assert.rejects(get(authPath,'other.invalid'),{code:'ERR_TLS_CERT_ALTNAME_INVALID'})
  await assert.rejects(get(authPath,host,[]),e=>['DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN'].includes(e.code))
  const auth=await get(authPath),resource=await get(resourcePath)
  for(const response of [auth,resource]){
    assert.equal(response.status,200)
    assert.match(response.headers['cache-control'],/no-store/)
    assert.equal(response.headers['set-cookie'],undefined)
    for(const hidden of [fixture.projectId,fixture.pilots[0].consentReference,env.MCP_PRIVATE_KEY,jwk.d,crmRole,privateRole])
      assert.ok(!response.body.includes(hidden),'Private metadata exposed')
  }
  assert.deepEqual(JSON.parse(auth.body),{issuer,authorization_response_iss_parameter_supported:true,authorization_endpoint:issuer+'/oauth/authorize',
    token_endpoint:issuer+'/oauth/token',revocation_endpoint:issuer+'/oauth/revoke',jwks_uri:issuer+'/jwks',
    response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
    token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],
    scopes_supported:['openid','analytics:read','offline_access']})
  assert.deepEqual(JSON.parse(resource.body),{resource:issuer+'/mcp',authorization_servers:[issuer],
    scopes_supported:['analytics:read'],bearer_methods_supported:['header']})
  for(const probe of ['wrong-host','wrong-proxy','plain']){
    const result=await get(apiPath+'?'+probe)
    assert.equal(result.status,403,probe)
    assert.equal(result.headers.location,undefined)
    assert.equal(result.body,'')
  }
  console.log('SYNTHETIC_HTTPS_PASS local TLS hostname and CA, canonical OAuth metadata, 3 edge refusals, 8 config refusals. No live ingress or provider verification.')
} finally {
  if(edge?.listening){edge.closeAllConnections();edge.close()}
  if(app && app.exitCode===null){app.kill('SIGTERM');await Promise.race([once(app,'exit'),delay(3000,undefined,{ref:false})]);if(app.exitCode===null)app.kill('SIGKILL')}
  rmSync(privateDir,{recursive:true,force:true})
}
