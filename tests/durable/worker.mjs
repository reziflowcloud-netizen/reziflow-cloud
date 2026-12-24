import assert from 'node:assert/strict'
import {createServer} from 'node:https'
import {createInterface} from 'node:readline'
import privateDriver from '../../serving/out/mcp/generated-private/index.js'


let stage='startup'
try{
  assert.equal(process.getuid(),65534)
  assert.equal(process.env.DATABASE_URL,undefined)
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
  // The disposable listener's transport configuration is never a serving input.
  const {endpoint,tls,port,revision:requestedRevision,...payload}=input
  const {start,revision}=requestedRevision===2?await import('../../serving/out/replacement/index.mjs'):await import('../../serving/out/mcp/index.mjs')
  assert.equal(revision,requestedRevision===2?'replacement':'mcp')
  const initialNames=new Set(Object.keys(process.env))
  const {serve,store,raw,preflight}=start(payload)
  if(payload.policy&&port<=3452){
    stage='installation'
    try{await preflight()}catch(error){
      const added=Object.keys(process.env).filter(k=>!initialNames.has(k)&&/^[A-Z_]{1,48}$/.test(k))
      stage+=' native-keys='+added.join(',')
      throw error
    }
    stage='ready'
  }
  assert.equal(raw.user,undefined)
  const server=createServer({...endpoint,ca:tls.ca,requestCert:true,rejectUnauthorized:true},(req,res)=>{
    if(req.socket.getPeerCertificate().subject.CN!=='proxy'||req.headers.forwarded||
       Object.keys(req.headers).some(k=>k.startsWith('x-forwarded-'))){
      res.writeHead(403);res.end();return
    }
    if(!req.url.startsWith('/api/legalhub/')){res.writeHead(404);res.end();return}
    res.setHeader('X-Synthetic-Next',String(process.pid))
    serve(req,res)
  })
  server.requestTimeout=12000
  await new Promise((ok,no)=>server.once('error',no).listen(port,'127.0.0.1',ok))
  process.stdout.write('READY '+process.pid+'\n')
  // Parent-only test control, no public administrative endpoint.
  for await(const line of lines){
    const command=JSON.parse(line)
    if(command.op==='stop')break
    if(command.op==='revoke'){
      const rows=(await store.list(input.config.pin)).filter(r=>!command.client||r.client===command.client)
      assert.equal(rows.length,1)
      await store.revoke(input.config.pin,rows[0].id)
    }
    else if(command.op==='rollback'){
      const fault=new Error('deliberate synthetic transaction fault')
      await assert.rejects(store.locked(input.config.pin.organizationId,async tx=>{
        const [slots]=await tx.$queryRaw`SELECT count(*)::int AS n FROM pg_locks WHERE pid=pg_backend_pid()
          AND locktype='advisory' AND classid=804554 AND objid IN (1,2) AND objsubid=2 AND granted`
        assert.equal(slots.n,1)
        await tx.$executeRaw`INSERT INTO analytics_private."Quota" (scope,minute,count) VALUES ('rollback-check',now(),1)`
        await tx.$executeRaw`INSERT INTO mcp_private."Journal" (connection,tool,outcome) VALUES ('rollback-check','analytics_summary','allowed')`
        throw fault
      }),e=>e===fault)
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

  process.exit(0)
}catch(error){
  const site=(error.stack||'').split('\n').filter(l=>l.includes('index.mjs:')).slice(0,5).map(l=>l.match(/index.mjs:(\d+)/)?.[1]).join(',')
  stage+=' '+site+' '+(/^[0-9A-Z]{5}$/.test(error.meta?.code)?error.meta.code:'')
  console.log('WORKER_REFUSED '+stage+' '+(/^P[0-9]{4}$/.test(error.code||error.errorCode)?error.code||error.errorCode:error.constructor.name))
  process.exit(1)
}
