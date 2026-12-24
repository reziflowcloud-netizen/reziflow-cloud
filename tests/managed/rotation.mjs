import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createPrivateKey,createPublicKey} from 'node:crypto'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {env,provision} from './evidence.mjs'
import {issue,deliver} from '../../serving/review/delivery.mjs'
import {digest} from '../../serving/protocol.mjs'
const project='isolated-project',deployment='isolated-mcp'
const runtime={...env,VERCEL_PROJECT_ID:project,VERCEL_DEPLOYMENT_ID:deployment,MCP_ENABLED:'true'}
const environment=digest(Object.entries({...runtime,MCP_SERVING_CONFIG:'signed-config'}).sort(([a],[b])=>a<b?-1:1))
const key=k=>createPrivateKey(readFileSync(process.env.CONTROL_ROOT+'/'+k))
const roots={release:createPublicKey(key('release')),custody:createPublicKey(key('custody'))}
const period=600000,start=Math.floor(Date.now()/period)*period
function worker(config){
  const child=spawn('sudo',['-n','-u','nobody','/usr/bin/env','-i',...Object.entries(runtime).map(([k,v])=>k+'='+v),process.execPath,'tests/managed/clock-worker.mjs'],{stdio:['pipe','pipe','ignore']})
  const done=once(child,'exit')
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  child.stdin.write(JSON.stringify(config)+'\n')
  return {async check(time,ok){
    child.stdin.write(String(time)+'\n')
    const result=(await lines.next()).value
    if(!/^CLOCK [0-9]+ [0-9]+ 2$/.test(result))throw Error('worker')
    console.log(result)
    assert.equal(result,ok?'CLOCK 200 401 2':'CLOCK 503 503 2')
  },async close(){child.stdin.end();await done}}
}
export async function exercise(boot,owner){
  const {tls,endpoint,crmEvidence,...config}=boot
  const template=structuredClone(boot)
  await provision(template)
  const make=(time,override={})=>{
    const epoch=Math.floor(time/period)
    const stamps={epoch,issued:epoch*period-120000,expires:(epoch+1)*period}
    const release=issue({...JSON.parse(template.proof.release.body),...stamps,...override},key('release'))
    const custody=issue({...JSON.parse(template.proof.custody.body),...stamps,environment,releaseDigest:digest(release.body)},key('custody'))
    return {release,custody}
  }
  const warm=worker(config)
  const publish=pair=>owner.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET LOCAL ROLE fixture_delivery')
    return deliver(tx,pair,roots)
  })
  const cold=async(time,ok)=>{
    const w=worker(config)
    try{await w.check(time,ok)}finally{await w.close()}
  }
  try{
    await warm.check(start,false)
    const original=make(start)
    await publish(original)
    await assert.rejects(publish(original))
    await warm.check(start,true)
    await owner.$executeRawUnsafe('GRANT INSERT ON pilot_control.receipt TO fixture_runtime')
    await warm.check(start,false)
    await owner.$executeRawUnsafe('REVOKE INSERT ON pilot_control.receipt FROM fixture_runtime')
    await warm.check(start,true)
    console.log('RECEIPT_WRITER_DRIFT_RECOVERY_PASS')
    await warm.check(start+period,false)
    for(const minute of [15,30]){
      const time=start+minute*60000
      const valid=make(time)
      await publish(valid)
      await warm.check(time,true)
      await cold(time,true)
      console.log('ROTATED_WARM_COLD_PASS',minute)
    }
    const time=start+1800010,epoch=Math.floor(time/period)
    const replace=pair=>owner.$executeRaw`UPDATE pilot_control.receipt SET packet=${JSON.stringify(pair)} WHERE epoch=${epoch}`
    // Superuser tampering in disposable fixture only. Delivery cannot update.
    for(const bad of [original,{release:make(time).release,custody:original.custody},make(time,{deployment:'other-deployment'}),make(time,{expires:time-1})]){
      await replace(bad)
      await warm.check(time,false)
      await cold(time,false)
    }
    await replace(make(time))
    await warm.check(time,true)
    await cold(time,true)
    console.log('STALE_ROLLBACK_MIXED_DEPLOYMENT_RECOVERY_NO_POST_RETRY_PASS')
  }finally{await warm.close()}
}
