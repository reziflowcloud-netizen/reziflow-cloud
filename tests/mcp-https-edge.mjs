// Standalone synthetic TLS + public metadata/ingress HELPER rehearsal only.
// This no longer starts the retired legacy Production Next activation path.
// The dedicated full-profile Next/OAuth proof has its own integration workflow.
// Both owned sockets bind/connect127.0.0.1. Hostnames are SNI/expected values only;
// no DNS, DB, model provider, live platform, credential profile or cloud request.
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,lstatSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import http from 'node:http'
import https from 'node:https'
import {compileVercelBuildBinding} from '../scripts/security/mcp-hosted-build-binding.mjs'
import {mcpHostingConfig,hostedDiscovery,hostedResource} from '../src/lib/mcp/hostingConfig.mjs'
import {hostedProfileEdgeConfig,verifyHostedProfileIngress} from '../src/lib/mcp/hostedProfileIngress.ts'

assert.equal(process.env.DATABASE_URL,'postgresql://synthetic@127.0.0.1:1/never_connect')
assert.equal(readdirSync('.').some(n=>/^\.env(?:\.local|\.production(?:\.local)?)?$/.test(n)),false)
const loopback='127.0.0.1',host='pilot.synthetic.invalid',issuer='https://'+host+'/api/legalhub'
const authPath='/.well-known/oauth-authorization-server/api/legalhub',resourcePath='/.well-known/oauth-protected-resource/api/legalhub/mcp',apiPath='/api/legalhub/mcp'
const privateDir=mkdtempSync(join(tmpdir(),'lh-synthetic-ingress-')),cert=join(privateDir,'cert.pem'),key=join(privateDir,'key.pem')
const secret=()=>randomBytes(48).toString('base64url'),digest=s=>createHash('sha256').update(s).digest('hex')
// Public fictional platform metadata is supplied to the pure helper. It is not
// an attestation of Vercel ingress or a deployable profile/capacity receipt.
const projectId='prj_syntheticHelper0001',deploymentId='dpl_syntheticHelper0001',ingressKey=secret()
const profile={version:2,issuer,projectId,deploymentId,environment:'preview',ingress:{kind:'vercel',projectId,deploymentId,environment:'preview'}}
const raw=JSON.stringify(profile),helperEnv={MCP_HOSTED_PROFILE_MODE:'dedicated-readonly-v1',MCP_HOSTED_PROFILE:raw,MCP_HOSTED_PROFILE_SHA256:digest(raw),MCP_HOSTED_INGRESS_KEY:ingressKey,MCP_DATA_MODE:'production',VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:projectId,VERCEL_DEPLOYMENT_ID:deploymentId,VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)}
let app,edge
try{
  // Deliberate compatibility change: activation using the former shared-CRM
  // profile is now forbidden, even before any connection could be constructed.
  const retired={MCP_ENABLED:'true',MCP_HOSTING_MODE:'vercel',MCP_DATA_MODE:'production'}
  assert.throws(()=>mcpHostingConfig(retired),/MCP_HOSTED_PROFILE_REQUIRED/)
  assert.equal(mcpHostingConfig({...retired,MCP_ENABLED:'false'}),null)
  assert.throws(()=>mcpHostingConfig({MCP_ENABLED:'false',MCP_HOSTING_MODE:'hosted-profile-v2'}),/MCP_HOSTED_PROFILE_REQUIRED/)
  const artifact=compileVercelBuildBinding({approvedProjectId:projectId,environment:'preview',sourceCommit:helperEnv.VERCEL_GIT_COMMIT_SHA,policySha256:helperEnv.MCP_HOSTED_PROFILE_SHA256},helperEnv)
  await assert.rejects(hostedProfileEdgeConfig(helperEnv),/INGRESS_REFUSED/)
  const config=await hostedProfileEdgeConfig(helperEnv,{json:artifact.json,sha256:artifact.sha256})
  assert.ok(config);assert.equal(config.testTransport,false)
  const openssl=process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl'
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host,'-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000,windowsHide:true})
  const ca=readFileSync(cert)
  app=http.createServer(async(req,res)=>{
    try{
      res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff')
      const allowed=await verifyHostedProfileIngress(config,helperEnv,req.method||'',req.url||'',String(req.headers.host||''),String(req.headers['x-forwarded-host']||''),String(req.headers['x-forwarded-proto']||''))
      if(!allowed){res.writeHead(403).end();return}
      if(req.url===authPath||req.url===resourcePath){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url===authPath?hostedDiscovery({issuer}):hostedResource({issuer})));return}
      res.writeHead(400).end() // Never exercise a valid MCP API in this helper.
    }catch{res.writeHead(500).end()}
  })
  app.listen(0,loopback);await once(app,'listening')
  edge=https.createServer({key:readFileSync(key),cert:ca,minVersion:'TLSv1.2'},(req,res)=>{
    const target=new URL(req.url,'https://'+host)
    if(![authPath,resourcePath,apiPath].includes(target.pathname)){res.writeHead(404).end();return}
    const headers={host,'x-forwarded-host':host,'x-forwarded-proto':'https'}
    if(target.pathname===apiPath){
      switch(target.search){case '?wrong-host':headers.host='other.synthetic.invalid';break;case '?wrong-proxy':headers['x-forwarded-host']='other.synthetic.invalid';break;case '?plain':headers['x-forwarded-proto']='http';break;default:res.writeHead(400).end();return}
    }
    const upstream=http.request({hostname:loopback,port:app.address().port,path:target.pathname,headers,agent:false},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res)})
    upstream.setTimeout(3000,()=>upstream.destroy())
    upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()});upstream.end()
  })
  edge.listen(0,loopback);await once(edge,'listening')
  function get(path,servername=host,trust=ca){return new Promise((resolve,reject)=>{
    const req=https.get({hostname:loopback,port:edge.address().port,path,headers:{host},servername,agent:false,rejectUnauthorized:true,ca:trust,timeout:5000},response=>{
      assert.equal(response.socket.authorized,true);assert.equal(response.socket.remoteAddress,loopback)
      let body='';response.setEncoding('utf8');response.on('data',s=>{body+=s;if(Buffer.byteLength(body)>16384)req.destroy(Error('SYNTHETIC_RESPONSE_LIMIT'))});response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body}))
    });req.on('timeout',()=>req.destroy(Error('LOCAL_TIMEOUT')));req.on('error',reject)
  })}
  await assert.rejects(get(authPath,'other.synthetic.invalid'),{code:'ERR_TLS_CERT_ALTNAME_INVALID'})
  await assert.rejects(get(authPath,host,[]),e=>['DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN'].includes(e.code))
  const auth=await get(authPath),resource=await get(resourcePath)
  for(const response of [auth,resource]){
    assert.equal(response.status,200);assert.match(response.headers['cache-control'],/no-store/);assert.equal(response.headers['set-cookie'],undefined)
    for(const hidden of [projectId,deploymentId,ingressKey,'PRIVATE KEY'])assert.ok(!response.body.includes(hidden),'Private helper metadata exposed')
  }
  assert.deepEqual(JSON.parse(auth.body),{issuer,authorization_response_iss_parameter_supported:true,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',revocation_endpoint:issuer+'/oauth/revoke',jwks_uri:issuer+'/jwks',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:['openid','analytics:read','offline_access']})
  assert.deepEqual(JSON.parse(resource.body),{resource:issuer+'/mcp',authorization_servers:[issuer],scopes_supported:['analytics:read'],bearer_methods_supported:['header']})
  for(const probe of ['wrong-host','wrong-proxy','plain']){const result=await get(apiPath+'?'+probe);assert.equal(result.status,403,probe);assert.equal(result.headers.location,undefined);assert.equal(result.body,'')}
  console.log('SYNTHETIC_HTTPS_HELPER_PASS fresh trusted TLS; wrong CA/hostname refused; canonical metadata;3 ingress-helper refusals; retired Production activation refused. Standalone helper only: no Next, DB, hosted platform, vendor or live proof.')
}finally{
  for(const server of [edge,app])if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  // Remove only the two known ephemeral synthetic files; never recursively
  // delete unknown fixture material or follow a reparse/symbolic link.
  assert.equal(resolve(privateDir),resolve(join(tmpdir(),privateDir.split(/[\\/]/).at(-1))))
  assert.ok(privateDir.split(/[\\/]/).at(-1).startsWith('lh-synthetic-ingress-'))
  assert.ok(!lstatSync(privateDir).isSymbolicLink())
  for(const file of [cert,key]){try{assert.ok(!lstatSync(file).isSymbolicLink());unlinkSync(file)}catch(error){if(error.code!=='ENOENT')throw error}}
  rmdirSync(privateDir)
}
