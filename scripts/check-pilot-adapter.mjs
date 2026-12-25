import {generateKeyPairSync,randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

// Standalone local process, synthetic keys, no external traffic.
process.env.VERCEL='1'
process.env.MCP_BRIDGE_ENABLED='false'
process.env.JWT_SECRET=randomBytes(48).toString('hex')
delete process.env.SHARED_DEMO_BINDING
delete process.env.BRIDGE_CONFIG
globalThis.fetch=async()=>{throw Error('Network disabled')}
const {GET,POST}=await import(pathToFileURL(resolve(process.argv[2],'src/app/bridge/route.js')))
const crmOrigin='https://crm.invalid'
const config={enabled:true,pilot:'TestRezidents',issuer:'https://mcp.invalid/api/legalhub',
  crmOrigin,authorityOrigin:'https://identity.invalid',pin:{id:1234,organizationId:'synthetic'},
  clients:['one','two'],callbacks:['https://one.invalid/token','https://two.invalid/token'],
  release:'a'.repeat(64),consent:'synthetic'}
function request(method='GET',host='crm.invalid',client='one'){
  return new Request(crmOrigin+'/bridge?uid=abcdefghijklmnopqrstuv&client='+client,
    {method,headers:{host,'x-forwarded-host':host,'x-forwarded-proto':'https'}})
}
assert.equal((await GET(request())).status,404)
process.env.MCP_BRIDGE_ENABLED='true'
process.env.BRIDGE_CONFIG=JSON.stringify({config,
  signing:generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'}),
  authority:generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'})})
for(const client of config.clients){
  const login=await GET(request('GET','crm.invalid',client))
  assert.equal(login.status,200)
  assert.equal(login.headers.get('cache-control'),'no-store')
  assert.match(await login.text(),/href="\/login"/)
}
assert.equal((await GET(request('GET','other.invalid'))).status,403)
assert.equal((await GET(request('GET','crm.invalid','unknown'))).status,403)
assert.equal((await POST(request('POST'))).status,403)
console.log('CRM_PILOT_ADAPTER_PASS')
const {createHmac}=await import('node:crypto')
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
function session(actor){
  const payload=[encode({alg:'HS256'}),encode({...config.pin,role:'admin',sessionVersion:1,
    exp:Math.floor(Date.now()/1000)+90,...actor})].join('.')
  return payload+'.'+createHmac('sha256',process.env.JWT_SECRET).update(payload).digest('base64url')
}
const manage=(actor,body)=>new Request(crmOrigin+'/bridge?manage=1',{
  method:body?'POST':'GET',body,
  headers:{host:'crm.invalid','x-forwarded-host':'crm.invalid','x-forwarded-proto':'https',
    origin:crmOrigin,cookie:'auth-token='+session(actor)}
})
const page=await GET(manage({}))
assert.equal(page.status,200)
const content=await page.text()
for(const name of ['ChatGPT','Claude'])assert.ok(content.includes(name))
assert.equal((await POST(manage({},'csrf=bad&provider=0'))).status,403)
for(const principal of [{id:1235},{organizationId:'sibling'},{role:'employee'},
  {sharedDemo:true},{sessionMode:'conference_demo'}]){
  assert.equal((await GET(manage(principal))).status,403)
}
process.env.SHARED_DEMO_BINDING='synthetic:1234'
assert.equal((await GET(manage({}))).status,403)
console.log('CRM_MANAGEMENT_PIN_DEMO_CSRF_PASS')
