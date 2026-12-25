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
