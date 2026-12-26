// Exercise the packaged bridge with a disposable signed session and no network.
import assert from 'node:assert/strict'
import {createHash,createHmac,generateKeyPairSync,randomBytes,sign,verify} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const bridge=pathToFileURL(resolve(process.argv[2],'src/app/bridge/route.js'))
const crm=generateKeyPairSync('ed25519'), authority=generateKeyPairSync('ed25519')
const crmOrigin='https://crm.invalid'
const config={enabled:true,pilot:'TestRezidents',issuer:'https://mcp.invalid/api/legalhub',
  crmOrigin,authorityOrigin:'https://identity.invalid',pin:{id:1234,organizationId:'synthetic'},
  clients:['one','two'],callbacks:['https://one.invalid/token','https://two.invalid/token'],
  release:'a'.repeat(64),consent:'synthetic'}
process.env.VERCEL='1'
process.env.MCP_BRIDGE_ENABLED='true'
process.env.JWT_SECRET=randomBytes(48).toString('hex')
delete process.env.SHARED_DEMO_BINDING
process.env.BRIDGE_CONFIG=JSON.stringify({config,currentManagement:true,
  signing:crm.privateKey.export({type:'pkcs8',format:'pem'}),
  authority:authority.publicKey.export({type:'spki',format:'pem'})})
const {GET}=await import(bridge)
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
function req(actor={},path='status=1'){
  const jwt=[encode({alg:'HS256'}),encode({...config.pin,role:'admin',sessionVersion:1,
    exp:Math.floor(Date.now()/1000)+90,...actor})].join('.')
  const token=jwt+'.'+createHmac('sha256',process.env.JWT_SECRET).update(jwt).digest('base64url')
  return new Request(crmOrigin+'/bridge?'+path,{
    headers:{host:'crm.invalid','x-forwarded-host':'crm.invalid','x-forwarded-proto':'https',
      origin:crmOrigin,cookie:'auth-token='+token}})
}
let calls=0,binding
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const ticket='a'.repeat(64)
globalThis.fetch=async(url,{body,redirect,credentials})=>{
  calls++
  assert.equal(redirect,'error')
  assert.equal(credentials,'omit')
  if(url===config.authorityOrigin+'/session'){
    const [data,signature]=JSON.parse(body)
    assert(verify(null,Buffer.from(data),crm.publicKey,Buffer.from(signature,'base64url')))
    const claim=JSON.parse(data)
    binding=claim.binding
    const reply=JSON.stringify({challenge:digest(claim),time:Date.now(),pair:[ticket,'b'.repeat(64)]})
    return Response.json([reply,sign(null,Buffer.from(reply),authority.privateKey).toString('base64url')])
  }
  assert.equal(url,config.issuer+'/client-status')
  const message=JSON.parse(body)
  assert.equal(message.ticket,ticket)
  assert.equal(digest('status:'+message.id),binding)
  return Response.json({chatgpt:'current',claude:'reports',privateField:'must not propagate'})
}
for(const principal of [{sharedDemo:true},{role:'employee'},{id:5},{organizationId:'other'}]){
  assert.equal((await GET(req(principal))).status,403)
}
for(const lang of ['ru','ua','pl']){
  const page=await GET(req({},'manage=1&lang='+lang))
  assert.equal(page.status,200)
  const html=await page.text()
  for(const name of ['ChatGPT','Claude'])assert(html.includes(name))
}
assert.equal(calls,0)
const response=await GET(req())
assert.equal(response.status,200)
assert.equal(response.headers.get('cache-control'),'no-store')
assert.deepEqual(await response.json(),{chatgpt:'current',claude:'reports'})
assert.equal(calls,2)
console.log('CANDIDATE_SIGNED_STATUS_AND_MANAGEMENT_PASS')
