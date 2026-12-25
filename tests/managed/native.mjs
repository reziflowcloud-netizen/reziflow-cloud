import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {signToken} from '../../src/lib/authToken.ts'
import {McpPrivateStore} from '../../src/lib/mcp/privateStore.mjs'
import {nativeAuthority,nativePrivate} from '../../serving/review/native.mjs'
import {nonce,digest} from '../../serving/protocol.mjs'

const root=process.env.NATIVE_ROOT
assert.ok(process.env.GITHUB_ACTIONS==='true'&&/^\/tmp\/lh-native-[a-zA-Z0-9]{6}$/.test(root))
process.env.JWT_SECRET=nonce()
const db=(cluster,user)=>new PrismaClient({datasourceUrl:'postgresql://'+user+'@localhost:25439/postgres?host='+root+'/'+cluster+'&connection_limit=1'})
const crm=db('crm','app_runtime'),control=db('crm','synthetic')
const privateA=db('ledger','native_runtime'),privateB=db('ledger','native_runtime')
const admin=db('ledger','synthetic')
const pin={id:1,organizationId:'A'},c={pin,enabled:true,pilot:'TestRezidents',release:nonce(),consent:'ref',
  issuer:'https://mcp.invalid/api/legalhub',crmOrigin:'https://crm.invalid',clients:['a','b'],
  callbacks:['https://a.invalid/cb','https://b.invalid/cb']}
const a=generateKeyPairSync('ed25519'),b=generateKeyPairSync('ed25519')
const decide=nativeAuthority(c,crm,a.privateKey,b.publicKey)
const key=Buffer.from(nonce(),'hex').toString('base64')
const ledger=db=>new McpPrivateStore(db,key,{requireConsent:true,consentPins:new Map([['A',{consentActorId:1,consentReference:'ref'}]])})
const store=ledger(privateA),instance=store=>nativePrivate(c,store,b.privateKey,a.publicKey)
const m=instance(store),other=instance(ledger(privateB))
const reply=async({packet},extra={})=>{
  const token=await signToken({...pin,role:'admin',sessionVersion:2,...extra})
  return decide(packet,{origin:c.crmOrigin,token,method:'POST',allow:'yes',csrf:digest(['native-csrf',token,packet])})
}
const count=async()=>Number((await admin.$queryRaw`SELECT count(*) AS n FROM mcp_private."Artifact"`)[0].n)
try{
  const uid=nonce(),x=m.consent('a',uid),y=other.consent('a',uid)
  await assert.rejects(reply(x,{sharedDemo:true}))
  await assert.rejects(reply(x,{id:2,organizationId:'B'}))
  await assert.rejects(reply(x,{sessionVersion:1}))
  await assert.rejects(reply(x,{role:'owner'}))
  await assert.rejects(y.accept(await reply(x)))
  const [u,v]=await Promise.all([reply(x),reply(y)])
  const results=await Promise.allSettled([x.accept(u),y.accept(v)])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  const grant=results.find(r=>r.status==='fulfilled').value
  await assert.rejects(x.accept(u))
  assert.equal(await count(),1)
  console.log('NATIVE_SESSION_TENANT_RACE_PASS')
  const allow=async()=>true
  const use=()=>m.use('a',grant,decide,allow)
  assert.equal(await use(),true)
  await assert.rejects(m.use('b',grant,decide,allow))
  await assert.rejects(m.use('a',grant,decide,async()=>{throw Error('rollback')}))
  assert.equal(await count(),2)
  await control.$executeRaw`UPDATE "User" SET role='employee' WHERE id=1`
  await assert.rejects(use())
  await control.$executeRaw`UPDATE "User" SET role='admin',"sessionVersion"=3 WHERE id=1`
  await assert.rejects(use())
  await control.$executeRaw`UPDATE "User" SET "sessionVersion"=2,"restrictedAccess"=true WHERE id=1`
  await assert.rejects(use())
  await control.$executeRaw`UPDATE "User" SET "restrictedAccess"=false WHERE id=1`
  await control.$executeRaw`UPDATE "Organization" SET status='inactive' WHERE id='A'`
  await assert.rejects(use())
  await control.$executeRaw`UPDATE "Organization" SET status='active' WHERE id='A'`
  await control.$executeRawUnsafe('GRANT app_runtime TO synthetic')
  await assert.rejects(use())
  await control.$executeRawUnsafe('REVOKE app_runtime FROM synthetic')
  assert.equal(await use(),true)
  const z=m.consent('b',nonce()),grantB=await z.accept(await reply(z))
  await store.revoke(pin,grant)
  await assert.rejects(use())
  assert.equal(await m.use('b',grantB,decide,allow),true)
  await store.configure(pin,false)
  await assert.rejects(m.use('b',grantB,decide,allow))
  console.log('NATIVE_ATOMIC_ROLLBACK_FRESH_AUTHORITY_REVOCATION_PASS')
} catch(error){
  console.error('NATIVE_FAILED',error?.name,error?.code,error?.stack?.match(/native\.mjs:\d+:\d+/g))
  process.exitCode=1
} finally{
  await Promise.all([control,crm,privateA,privateB,admin].map(db=>db.$disconnect()))
}
