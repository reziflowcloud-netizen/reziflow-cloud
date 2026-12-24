import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {HostedOuterAdmission} from '../src/lib/mcp/hostedProfileAdmission.mjs'

test('one outer transaction; bounded queue refuses overflow and expires without late work',async()=>{
 const gate=new HostedOuterAdmission();let release,active=0,maximum=0,lateCalls=0
 const hold=new Promise(resolve=>{release=resolve})
 const first=gate.run(async()=>{active++;maximum=Math.max(maximum,active);await hold;active--;return 'first'})
 await delay(1)
 const second=gate.run(async()=>{lateCalls++;return 'late'})
 const third=gate.run(async()=>{lateCalls++;return 'late'})
 const ended=Promise.allSettled([second,third])
 await assert.rejects(gate.run(async()=>{lateCalls++;return 'overflow'}),/ANALYTICS_UNAVAILABLE/)
 await delay(550)
 assert.ok((await ended).every(r=>r.status==='rejected'))
 assert.equal(lateCalls,0);release();assert.equal(await first,'first')
 assert.equal(await gate.run(async()=> 'after-timeout'),'after-timeout');assert.equal(maximum,1)
})
test('queued caller starts only after release; rejection also releases admission',async()=>{
 const gate=new HostedOuterAdmission();let release,secondStarted=false
 const hold=new Promise(resolve=>{release=resolve})
 const first=gate.run(async()=>{await hold;throw Error('synthetic-failure')})
 const observed=assert.rejects(first,/synthetic-failure/)
 const second=gate.run(async()=>{secondStarted=true;return 2})
 await delay(10);assert.equal(secondStarted,false);release();await observed;assert.equal(await second,2)
 assert.equal(await gate.run(async()=>3),3)
})

test('release handles are idempotent and cannot admit two outer callbacks',async()=>{
 const gate=new HostedOuterAdmission(),first=await gate.take();let releaseSecond,secondStarted=false,thirdStarted=false
 const hold=new Promise(resolve=>{releaseSecond=resolve})
 const second=gate.run(async()=>{secondStarted=true;await hold})
 const third=gate.run(async()=>{thirdStarted=true})
 first();first();await delay(5);assert.equal(secondStarted,true);assert.equal(thirdStarted,false)
 releaseSecond();await Promise.all([second,third]);assert.equal(thirdStarted,true)
})
