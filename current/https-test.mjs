import assert from 'node:assert/strict'
import {randomBytes,randomUUID,generateKeyPairSync} from 'node:crypto'
import {createServer} from 'node:https'
import {setDefaultCACertificates} from 'node:tls'
import {once} from 'node:events'
import {execFileSync} from 'node:child_process'
import {readFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {PrismaClient} from '@prisma/client'
import {seed} from './fixture.mjs'
import {readerHandler} from './https-server.mjs'
import {createRemoteReader} from './https-client.mjs'
import {launch} from '../serving/entry-routes.mjs'

const url=new URL(process.env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.pathname,'/current_fixture')
assert.equal(url.username,'synthetic')
assert(!url.search&&!process.env.VERCEL)
const owner=new PrismaClient()
let db,server
try{
  const {principal:p,other,foreign}=await seed(owner)
  const password=randomBytes(32).toString('hex')
  const role='legalhub_testrezidents_current'
  const ddl=readFileSync('current/review/current-reader.sql','utf8')
  try{
    execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-v','tenant='+p.organizationId,'-v','actor='+p.id],{
      env:{...process.env,PGUSER:'synthetic',PGPASSWORD:url.password,PGDATABASE:'current_fixture',PGHOST:url.hostname,PGPORT:url.port},
      input:"BEGIN;\n"+ddl+"\nGRANT CONNECT ON DATABASE current_fixture TO "+role+"; ALTER ROLE "+role+" LOGIN PASSWORD '"+password+"'; COMMIT;",
      stdio:'pipe',timeout:15000})
  }catch{throw Error('CURRENT_ROLE_INSTALL')}
  url.username=role
  url.password=password
  url.searchParams.set('schema','legalhub_current')
  url.searchParams.set('connection_limit','1')
  db=new PrismaClient({datasourceUrl:url.href,log:[]})
  const rows=await db.$queryRaw`SELECT id FROM "Case"`
  assert.equal(rows.length,4)
  assert(!rows.some(r=>r.id===foreign.id))
  assert.equal((await db.$queryRaw`SELECT id FROM "Payment"`).length,6)
  assert.equal((await db.$queryRaw`SELECT id FROM "Lead"`).length,4)
  assert.equal((await db.$queryRaw`SELECT id FROM "Task"`).length,3)
  await assert.rejects(db.$queryRaw`SELECT id FROM public."Case"`)
  await assert.rejects(db.$queryRaw`SELECT email FROM "User"`)
  await assert.rejects(db.$queryRaw`SELECT notes FROM "Case"`)
  await assert.rejects(db.$queryRaw`SELECT name FROM "Employee"`)
  await assert.rejects(db.$queryRaw`SELECT url FROM "CaseDocument"`)
  await assert.rejects(db.$executeRaw`UPDATE "Task" SET status='done'`)
  console.log('CURRENT_RESTRICTED_ROLE_PASS')

  const dir=mkdtempSync(join(tmpdir(),'lh-synthetic-tls-'))
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem')
  const openssl=process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl'
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-days','1','-nodes','-subj','/CN=localhost',
    '-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'pipe'})
  setDefaultCACertificates([readFileSync(cert,'utf8')])
  let app
  server=createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>app(req,res))
  unlinkSync(key);unlinkSync(cert);rmdirSync(dir)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const config={enabled:true,pilot:'TestRezidents',issuer:'https://mcp.example.invalid/api/legalhub',
    crmOrigin:'https://app.example.invalid',authorityOrigin:'https://127.0.0.1:'+server.address().port,
    clients:['test-a','test-b'],callbacks:['https://a.example.invalid/','https://b.example.invalid/'],
    release:randomBytes(32).toString('hex'),consent:'current-fixture',pin:p}
  const a=generateKeyPairSync('ed25519'),m=generateKeyPairSync('ed25519')
  const selectionKey=randomBytes(32).toString('base64')
  const replica=()=>launch('authority',readerHandler(config,db,selectionKey,a.privateKey,m.publicKey))
  app=replica()
  const run=createRemoteReader(config,m.privateKey,a.publicKey)
  const connection=randomUUID()
  const ask=input=>run(p,{action:'query',connection,input})
  assert.equal(await run(p,{action:'authorize'}),true)
  const result=await ask({domain:'cases',groupBy:'employee'})
  assert.equal(result.total.debt,'1100.00')
  assert.equal((await ask({domain:'leads',source:'facebook_lead_ads'})).total.count,1)
  assert.equal((await ask({domain:'tasks'})).total.count,3)
  assert.equal((await ask({domain:'cases',staff:'mine'})).total.count,2)
  app=replica()
  const cmd={action:'records',connection,input:{selection:result.selection,limit:1}}
  const page=await run(p,cmd)
  assert.equal(page.records.length,1)
  assert(page.next)
  await assert.rejects(run(p,{...cmd,connection:randomUUID()}),e=>e.code==='STALE_SELECTION')
  await assert.rejects(run(other,cmd))
  await assert.rejects(run({...p,sessionVersion:p.sessionVersion+1},cmd))
  const wrong=createRemoteReader(config,generateKeyPairSync('ed25519').privateKey,a.publicKey)
  await assert.rejects(wrong(p,cmd))
  const fake=createRemoteReader(config,m.privateKey,generateKeyPairSync('ed25519').publicKey)
  await assert.rejects(fake(p,cmd))
  await owner.organization.update({where:{id:p.organizationId},data:{status:'inactive'}})
  await assert.rejects(run(p,cmd))
  assert.equal((await db.$queryRaw`SELECT id FROM "Case"`).length,0)
  await owner.organization.update({where:{id:p.organizationId},data:{status:'active'}})
  await owner.user.update({where:{id:p.id},data:{restrictedAccess:true}})
  await assert.rejects(run(p,cmd))
  assert.equal((await db.$queryRaw`SELECT id FROM "Case"`).length,0)
  console.log('CURRENT_SIGNED_HTTPS_PASS')
}finally{
  server?.closeAllConnections()
  server?.close()
  await db?.$disconnect()
  await owner.$disconnect()
}
