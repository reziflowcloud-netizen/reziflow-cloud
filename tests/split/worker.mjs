import assert from 'node:assert/strict'
import {createServer} from 'node:https'
import {createInterface} from 'node:readline'
import {resolve} from 'node:path'
import next from 'next'
import privateDriver from './generated-private/index.js'
import {splitHandler} from '../../scripts/security/split-pilot.mjs'

let stage='startup'
try{
  assert.equal(process.getuid(),65534)
  assert.equal(process.env.MCP_SPLIT_FIXTURE,'8041852969')
  assert.deepEqual(Object.keys(privateDriver.Prisma.ModelName),['Journal'])
  const control=createInterface({input:process.stdin})
  const lines=control[Symbol.asyncIterator]()
  const input=JSON.parse((await lines.next()).value)
  const url=new URL(input.privateUrl)
  assert.equal(url.hostname,'127.0.0.1')
  assert.equal(url.pathname,'/private_fixture')
  assert.equal(url.username,'fixture_runtime')
  assert.equal(url.searchParams.get('connection_limit'),'1')
  assert.equal(url.searchParams.get('sslaccept'),'strict')
  const raw=new privateDriver.PrismaClient({datasourceUrl:url.href,log:[]})
  assert.equal(raw.user,undefined)
  stage='adapter'
  const {serve,store}=splitHandler(raw,input)
  stage='role'
  const [identity]=await raw.$queryRaw`SELECT current_user::text AS name`
  assert.equal(identity.name,'fixture_runtime')
  stage='ledger'
  assert.equal(await store.enabled(input.config.pin.organizationId),true)
  stage='quota'
  await store.quota('fixture-start',4)
  process[Symbol.for('legalhub.split.fixture')]=serve
  stage='prepare'
  const app=next({dev:false,dir:resolve('tests/split'),hostname:'127.0.0.1',port:input.port})
  await app.prepare()
  const handler=app.getRequestHandler()
  const server=createServer({...input.endpoint,ca:input.tls.ca,requestCert:true,rejectUnauthorized:true},(req,res)=>{
    if(req.socket.getPeerCertificate().subject.CN!=='proxy'||req.headers.forwarded||
       Object.keys(req.headers).some(k=>k.startsWith('x-forwarded-'))){
      res.writeHead(403);res.end();return
    }
    if(!req.url.startsWith('/api/legalhub/')){res.writeHead(404);res.end();return}
    handler(req,res)
  })
  server.requestTimeout=12000
  await new Promise((ok,no)=>server.once('error',no).listen(input.port,'127.0.0.1',ok))
  process.stdout.write('READY '+process.pid+'\n')
  // Parent-only test control, no public administrative endpoint.
  for await(const line of lines){
    const command=JSON.parse(line)
    if(command.op==='stop')break
    if(command.op==='revoke'){
      const rows=await store.list(input.config.pin)
      assert.equal(rows.length,1)
      await store.revoke(input.config.pin,rows[0].id)
    }
    else if(command.op==='probe'){
      const [stats]=await raw.$queryRaw`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE state='idle')::int AS idle FROM pg_stat_activity WHERE usename=current_user`
      console.log('POOL '+stats.total+' '+stats.idle)
    }else if(command.op==='block'){
      await store.locked(input.config.pin.organizationId,async tx=>{
        console.log('LOCKED')
        await tx.$queryRaw`SELECT 1 FROM pg_sleep(1.6)`
      })
    }else throw Error()
    console.log('DONE')
  }
  server.closeAllConnections()
  await new Promise(ok=>server.close(ok))
  await raw.$disconnect()
  await app.close()
  process.exit(0)
}catch(error){
  console.log('WORKER_REFUSED '+stage+' '+(/^P[0-9]{4}$/.test(error.code||error.errorCode)?error.code||error.errorCode:error.constructor.name))
  process.exit(1)
}
