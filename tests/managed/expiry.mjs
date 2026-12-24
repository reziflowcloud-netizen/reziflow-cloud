import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {crmHandler} from '../../serving/crm.mjs'
import {signToken} from '../../src/lib/authToken.ts'
import {scopeOf,nonce,digest,seal} from '../../serving/protocol.mjs'
const socket=process.env.PGHOST
assert.match(socket,/^\/tmp\/lh-bridge-[a-zA-Z0-9]{6}\/socket$/)
const client=(user,schema)=>new PrismaClient({datasourceUrl:'postgresql://'+user+'@localhost:25436/isolated_review?host='+socket+'&schema='+schema+'&connection_limit=1'})
const db=client('auth_role','bridge'),owner=client('synthetic','public')
const a=generateKeyPairSync('ed25519'),m=generateKeyPairSync('ed25519')
const pin={id:1,organizationId:'a'},crmOrigin='https://crm.invalid'
const config={enabled:true,pin,clients:['pilot'],callbacks:['https://client.invalid/callback'],issuer:'https://mcp.invalid/api/legalhub',crmOrigin,release:nonce(),consent:nonce()}
const handler=crmHandler(db,{config,signing:a.privateKey.export({format:'pem',type:'pkcs8'}),peer:m.publicKey.export({format:'pem',type:'spki'})})
process.env.JWT_SECRET=nonce()
const uid=nonce(),uri='/bridge?client=pilot&uid='+uid
async function call(actor,body='',decision=false){
 const headers={host:'crm.invalid'}
 if(!decision){
   headers.cookie='auth-token='+await signToken({...actor,sessionVersion:2})
   if(body)headers.origin=crmOrigin
 }
 let status=200,value,location
 await handler({headers,url:decision?'/decision':uri,method:body?'POST':'GET',socket:{encrypted:true},
   async *[Symbol.asyncIterator](){yield body}},
   {setHeader(){},writeHead(s,h){status=s;location=h?.location},end(v){value=v}})
 return {status,value,location}
}
try{
 for(const actor of [{...pin,sharedDemo:true},{...pin,id:2},{id:3,organizationId:'b'}])assert.equal((await call(actor)).status,403)
 process.env.SHARED_DEMO_BINDING='a:1'
 assert.equal((await call({...pin,sharedDemo:true,role:'employee',sessionMode:'conference_demo'})).status,403)
 // An ordinary token issued before the demo binding is invalid. No consent.
 const invalid=await call(pin)
 assert.equal(invalid.status,303)
 assert.ok(invalid.location.startsWith('/login?next='))
 assert.equal((await call(pin,'allow=yes')).status,403)
 delete process.env.SHARED_DEMO_BINDING
 const page=await call(pin)
 assert.equal(page.status,200)
 const csrf=page.value.match(/name="csrf" value="([^"]+)"/)[1]
 await owner.$executeRawUnsafe("INSERT INTO bridge.state SELECT md5(i::text)||md5(i::text),0,now()-interval '1 minute' FROM generate_series(1,35) i")
 const issued=await call(pin,'allow=yes&csrf='+csrf)
 assert.equal(issued.status,303)
 const count=async()=>Number((await owner.$queryRawUnsafe('SELECT count(*) AS n FROM bridge.state WHERE expires<now()'))[0].n)
 assert.equal(await count(),3)
 const [,view,approve]=new URL(issued.location).hash.slice(1).split('.')
 const ask=(phase,handle)=>call(null,seal({scope:scopeOf(config),client:'pilot',phase,handle,binding:digest(uid),time:Date.now(),nonce:nonce(),version:null},m.privateKey),true)
 assert.equal((await ask('view',view)).status,200)
 assert.equal(await count(),0)
 assert.equal((await ask('approve',approve)).status,200)
 const grant=()=>call(null,seal({scope:scopeOf(config),client:'pilot',phase:'grant',handle:nonce(),binding:nonce(),time:Date.now(),nonce:nonce(),version:2},m.privateKey),true)
 assert.equal((await grant()).status,200)
 await owner.$executeRawUnsafe("UPDATE bridge.state SET expires=now()-interval '1 second' WHERE expires>now()+interval '30 minutes'")
 assert.equal((await grant()).status,403)
 console.log('CONSENT_EXPIRY_PASS')
 await owner.$executeRawUnsafe('UPDATE public."User" SET "restrictedAccess"=true WHERE id=1')
 assert.equal((await call(pin)).status,403)
 console.log('IDENTITY_DEMO_CLEANUP_PASS')
}finally{await db.$disconnect();await owner.$disconnect()}
