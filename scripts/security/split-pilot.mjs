// Server-only synthetic adapter. Requires the disposable Next harness, no route in the CRM build.
import {createPrivateKey,createPublicKey} from 'node:crypto'
import {request} from 'node:https'
import {syntheticPilot,digest,deny} from './pilot-decision.mjs'
import {summaryOutput} from '../../src/lib/mcp/schemas.mjs'
import {assertSplitFixtureSession} from '../../src/lib/mcp/hostedProfileAttestation.ts'
import {HostedMcpPrivateStore} from '../../src/lib/mcp/hostedProfileAdmission.mjs'
import {createMcpApp} from '../../src/lib/mcp/server.mjs'
import {AnalyticsError} from '../../src/lib/analytics/policy.ts'

function ask(tls,packet){
  return new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:3444,path:'/decision',method:'POST',
      ca:tls.ca,cert:tls.cert,key:tls.key,rejectUnauthorized:true,agent:false,
      signal:AbortSignal.timeout(2200)},res=>{
      if(res.statusCode!==200){res.resume();reject(Error());return}
      let data=''
      res.setEncoding('utf8')
      res.on('data',part=>{data+=part;if(data.length>4096)res.destroy(Error())})
      res.on('error',reject)
      res.on('end',()=>resolve(data))
    })
    req.on('error',reject)
    req.end(packet)
  })
}

// McpPrivateStore.locked owns one transaction. Never call the pool recursively.
export function privateFacade(raw,attestation){
  const transaction=fn=>raw.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout='500ms'")
    await assertSplitFixtureSession(tx,attestation)
    return fn(tx)
  },{maxWait:500,timeout:8500})
  return Object.freeze({$transaction:transaction,
    $queryRaw:(...args)=>transaction(tx=>tx.$queryRaw(...args)),
    $executeRaw:(...args)=>transaction(tx=>tx.$executeRaw(...args))})
}

export async function lockedProjection(tx,config){
  const {pin:{id,organizationId:org},release}=config
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${org},0))`
  for(const [scope,max] of [['org:'+org,120],['actor:'+org+':'+id,30]]){
    const rows=await tx.$queryRaw`INSERT INTO analytics_private."Quota" (scope,minute,count)
      VALUES (${scope},date_trunc('minute',statement_timestamp()),1)
      ON CONFLICT (scope,minute) DO UPDATE SET count="Quota".count+1 WHERE "Quota".count<${max} RETURNING count`
    if(rows.length!==1)throw new AnalyticsError(429,'RATE_LIMITED')
  }
  const rows=await tx.$queryRaw`SELECT payload FROM analytics_private."Release" WHERE organization=${org} AND month='synthetic-projection-v2'`
  if(rows.length!==1)deny()
  const bundle=summaryOutput.parse(rows[0].payload)
  if(digest(['synthetic',org,bundle])!==release)deny()
  return bundle
}

export function splitHandler(raw,input){
  const {config,tls,attestation}=input
  if(process.env.MCP_SPLIT_FIXTURE!=='8041852969'||config.enabled!==true||
     config.issuer!=='https://127.0.0.1:3443/api/legalhub'||process.env.VERCEL||
     Object.keys(process.env).some(k=>/DATABASE_URL|DIRECT_URL|CRM|JWT_SECRET|ANALYTICS_QA_URL/.test(k)))deny()
  if(attestation.profile.private.role!==attestation.privateRole)deny()
  const db=privateFacade(raw,attestation)
  const {pin,consent}=config
  const store=new HostedMcpPrivateStore(db,input.encryption,{requireConsent:true,consentPins:new Map([
    [pin.organizationId,{consentActorId:pin.id,consentReference:consent}]
  ])})
  const base=syntheticPilot(config,wire=>ask(tls,wire),createPrivateKey(input.signing),createPublicKey(input.authority),input.bundle)
  const pilot=Object.freeze({...base,splitLoopback:true,
    async boundSummary(tx,actor,args){
      if(actor.id!==pin.id||actor.organizationId!==pin.organizationId)deny()
      const current=await lockedProjection(tx,config)
      base.query(actor,args) // same sealed month, summary only
      return current
    }})
  const app=createMcpApp({enabled:true,issuer:config.issuer,pathPrefix:'/api/legalhub',clients:input.clients,
    cookieKeys:input.cookies,jwks:input.jwks,store,analytics:pilot,syntheticPilot:pilot,
    ingressGuard:req=>req.socket.encrypted===true&&req.socket.remoteAddress==='127.0.0.1'&&
      req.headers.host==='127.0.0.1:3443'&&!req.headers.forwarded&&
      !Object.keys(req.headers).some(k=>k.startsWith('x-forwarded-'))&&
      !/(__Host-crm|auth-token|legalhub-mcp-session)=/.test(req.headers.cookie||'')}).app
  const serve=(req,res)=>new Promise(resolve=>{
    res.once('finish',resolve);res.once('close',resolve)
    app(req,res)
  })
  return {serve,store}
}
