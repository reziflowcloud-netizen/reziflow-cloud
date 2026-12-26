import assert from 'node:assert/strict'
import pg from 'npm:pg@8.23.1'
import {serveEdge} from '../edge-out/supabase/functions/legalhub-sandbox/serve.js'
import {store} from '../edge-out/supabase/functions/legalhub-sandbox/store.js'
import {mock} from './provider.mjs'
const pool=new pg.Pool({host:'127.0.0.1',port:55496,database:'sandbox_qa',user:'lh_sandbox_worker',
  password:Deno.env.get('WORKER_PASSWORD'),max:2})
const cron='t'.repeat(48),secret='whsec_'+'s'.repeat(48)
const state={i:4,start:Number(Deno.env.get('START')),cancel:true}
const env={CRON_SECRET:cron,SANDBOX_SIGNING_SECRET:secret,SANDBOX_ACCOUNT:'acct_A'}
const jobs=[]
const app=serveEdge(env,store(pool),mock(state),job=>jobs.push(job))
const origin='https://invalid.local/legalhub-sandbox/'
const sync=()=>app(new Request(origin+'sync',{headers:{authorization:'Bearer '+cron}}))
try{
  assert.equal((await app(new Request(origin+'sync'))).status,404)
  assert.equal((await app(new Request(origin+'other'))).status,404)
  const signed=async timestamp=>{
    const {createHmac}=await import('node:crypto')
    const sig=createHmac('sha256',cron).update('GET /sync '+timestamp).digest('hex')
    return app(new Request(origin+'sync',{headers:{authorization:'Bearer v1.'+timestamp+'.'+sig}}))
  }
  assert.equal((await signed(Math.floor(Date.now()/1000)-120)).status,404)
  assert.equal((await signed(Math.floor(Date.now()/1000))).status,200)
  assert.deepEqual(await (await sync()).json(),{plan:'starter',limit:100,status:'active',canAddClient:true})
  const t=Math.floor(Date.now()/1000)
  const payload=JSON.stringify({id:'evt_fixtureCancel',object:'event',livemode:false,api_version:'2026-12-16.endive',
    type:'customer.subscription.deleted',created:t,data:{object:{object:'subscription',livemode:false,id:'sub_A',customer:'cus_A'}}})
  const {createHmac}=await import('node:crypto')
  const h=createHmac('sha256',secret).update(t+'.'+payload).digest('hex')
  state.canceled=true
  const send=()=>app(new Request(origin+'stripe',{method:'POST',headers:{'stripe-signature':'t='+t+',v1='+h},body:payload}))
  assert.equal((await send()).status,204)
  await Promise.all(jobs)
  assert.equal((await send()).status,204)
  assert.deepEqual(await (await sync()).json(),{plan:'free',limit:50,status:'canceled',canAddClient:false})
  console.log('DENO_CRM_ACCESS_PASS active=Starter client51=allowed, canceled=Free client51=refused')
}finally{await pool.end()}
