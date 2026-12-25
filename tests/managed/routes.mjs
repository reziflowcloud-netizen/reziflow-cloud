import {mkdtempSync,mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mcpConsentReturn} from '../../src/lib/mcpConsentReturn.ts'
import {hostedTransportRouteHash} from '../../src/lib/mcp/hostedProfile.mjs'
import {pack} from '../../serving/pack-split.mjs'
import {selector,launch} from '../../serving/entry-routes.mjs'

const prefix='/api/legalhub'
const paths={
  mcp:['/mcp','/bridge','/consent/sample','/oauth/authorize?code_challenge=x','/oauth/authorize/sample',
    '/oauth/token','/oauth/revoke','/jwks','/.well-known/oauth-protected-resource',
    '/.well-known/oauth-authorization-server','/.well-known/openid-configuration'].map(p=>prefix+p),
  crm:['/bridge?uid=sample&client=test'],authority:['/decision','/session','/current']
}
const aliases=['oauth-authorization-server','openid-configuration','oauth-protected-resource'].map(
  key=>'/.well-known/'+key+prefix+(key==='oauth-protected-resource'?'/mcp':''))
paths.mcp.push(...aliases)

for(const side of ['crm','authority','mcp']){
  const accepted=new RegExp(selector(side))
  const res={setHeader(){},writeHead(s){assert.equal(s,404)},end(){return false}}
  for(const path of paths[side]){
    assert(accepted.test(path.split('?')[0]))
    const method=/\/(mcp|decision|session|current|token|revoke)$/.test(path)&&!aliases.includes(path)?'POST':'GET'
    const req={method,url:path}
    assert.equal(launch(side,r=>{
      assert.equal(r,req)
      assert.equal(r.method,method)
      return r.url
    })(req,res),aliases.includes(path)?prefix+path.split(prefix)[0]:path)
  }
  for(const path of Object.keys(paths).filter(k=>k!==side).flatMap(k=>paths[k]).concat(['/login','/lh-'+side,'/','/api/legalhubx/mcp'])){
    assert(!accepted.test(path.split('?')[0]))
  }
  if(side==='mcp')for(const url of aliases)assert.equal(launch(side,()=>assert.fail())({method:'POST',url},res),false)
}
console.log('SPLIT_ROUTE_CONTRACT_PASS')

async function smoke(){
  const {createServer}=await import('node:http')
  const {default:handler}=await import('./entry.mjs')
  const server=createServer(handler)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try{
    for(const path of JSON.parse(process.argv[1])){
      const post=/\/(mcp|decision|session|current|token|revoke)$/.test(path)&&!path.startsWith('/.well-known')
      const r=await fetch('http://127.0.0.1:'+server.address().port+path,{
        method:post?'POST':'GET',body:post?'{}':undefined,redirect:'error',signal:AbortSignal.timeout(2000)})
      if(r.status!==404||r.headers.get('cache-control')!=='no-store'||await r.text())throw Error('OFF refused')
    }
  }finally{server.closeAllConnections();server.close()}
}

if(process.argv[2]){
  assert.equal(process.argv[2],'serving/candidate')
  const path='/bridge?uid='+'a'.repeat(32)+'&client=pilot'
  assert.equal(mcpConsentReturn(path),path)
  for(const unsafe of ['/'+path,path+'&next=bad',path+'#bad',path+'%0a'])assert.equal(mcpConsentReturn(unsafe),null)
  const {privateRoute}=await import('../../serving/candidate/mcp/index.mjs')
  const ca='tests/durable/public-ca.crt'
  const projectRef='a'.repeat(20),transport={kind:'supavisor-session',projectRef,username:'pilot.'+projectRef}
  const url='postgresql://'+transport.username+':fixture@local.pooler.supabase.com:5432/postgres?sslcert='+ca+'&sslaccept=strict&sslmode=require&connection_limit=1&connect_timeout=2&pool_timeout=2&socket_timeout=5'
  const role={transport,routeHash:hostedTransportRouteHash(url,transport),caSha256:createHash('sha256').update(readFileSync(ca)).digest('hex')}
  const check=privateUrl=>privateRoute({privateUrl,attestation:{privateRole:'pilot',profile:{private:role}}})
  assert.equal(check(url),url)
  for(const bad of ['6543','6544'])assert.throws(()=>check(url.replace('5432',bad)))
  assert.throws(()=>check(url.replace('local.','other.')))
  assert.throws(()=>check(url.replace(projectRef,'b'.repeat(20))))
  console.log('RETURN_AND_SESSION_ROUTE_OFFLINE_PASS')
  const root=mkdtempSync(join(tmpdir(),'lh-split-'))
  for(const side of ['crm','authority','mcp']){
    const dir=join(root,side)
    mkdirSync(dir)
    const out=pack(dir,process.argv[2],side,ca)
    const read=p=>JSON.parse(readFileSync(p,'utf8'))
    const {routes,version}=read(join(out,'config.json'))
    assert.equal(version,3)
    const [route]=routes
    assert.deepEqual(route,{src:selector(side),dest:'/lh-'+side,check:true})
    const cwd=join(out,'functions',route.dest+'.func')
    const config=read(join(cwd,'.vc-config.json'))
    assert.equal(config.handler,'entry.mjs')
    assert.equal(config.shouldAddHelpers,false)
    const code='await ('+smoke.toString()+')()'
    execFileSync(process.execPath,['--input-type=module','-e',code,JSON.stringify(paths[side])],
      {cwd,env:{PATH:process.env.PATH},timeout:20000,stdio:'inherit'})
    console.log('PACKAGED_OFF_PASS',side,paths[side].length)
  }
}
