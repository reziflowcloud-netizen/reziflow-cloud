import assert from 'node:assert/strict'
import {randomBytes,createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {once} from 'node:events'
import {fork} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import pg from 'pg'
import {PrismaClient} from '@prisma/client'
import {assertBillingLimit} from '../edge-out/supabase/functions/legalhub-sandbox/billing.js'
import {execFileSync} from 'node:child_process'
import {register} from '../import.mjs'
import {invoice,mock} from './provider.mjs'
import {store} from '../bundle/lib/store.js'
import {transport,account} from '../bundle/lib/service.js'
import stripe from '../bundle/api/stripe.js'
import cron from '../bundle/api/reconcile.js'
assert.equal((await stripe.fetch(new Request('https://example.invalid'))).status,404)
assert.equal((await cron.fetch(new Request('https://example.invalid'))).status,404)
assert.throws(()=>transport('wrong-mode'))
await assert.rejects(account(mock({}),'acct_B',{account:'acct_A',subscription:'sub_A'}))
await assert.rejects(account(mock({i:1,start:1}),'acct_A',{account:'acct_A',subscription:'sub_A',customer:'cus_B',price:'price_A'}))
const db=new pg.Pool({host:'127.0.0.1',port:55496,database:'sandbox_qa',user:'synthetic',
  password:process.env.QA_PASSWORD})
const sql=async(q,args)=>(await db.query(q,args)).rows
const crm=new PrismaClient({datasourceUrl:'postgresql://synthetic:'+encodeURIComponent(process.env.QA_PASSWORD)+
  '@127.0.0.1:55496/sandbox_qa?schema=stripe_crm'})
async function exerciseCRM(plan,allowed){
  const organizationId='stripe-fixture-single'
  const org=await crm.organization.findUniqueOrThrow({where:{id:organizationId},select:{plan:true}})
  assert.equal(org.plan,plan)
  const rollback=new Error('completed synthetic insert')
  await assert.rejects(crm.$transaction(async tx=>{
    await assertBillingLimit(organizationId,'clients',1,tx)
    await tx.client.create({data:{organizationId,firstName:'Synthetic',lastName:'Example'},select:{id:true}})
    assert.equal(await tx.client.count({where:{organizationId}}),51)
    throw rollback
  }),e=>allowed?e===rollback:e.code==='BILLING_LIMIT_REACHED'&&e.used===50&&e.limit===50)
  assert.equal(await crm.client.count({where:{organizationId}}),50)
}
const token=()=>randomBytes(24).toString('hex')
const password=token(),secret='whsec_'+token(),cronKey=token()
const start=Math.floor(Date.now()/1000)
const state={i:1,start}
let child,url
async function launch(fixture){
  child=fork(new URL('./worker.mjs',import.meta.url),[],{env:{
    PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,WORKER_PASSWORD:password,SECRET:secret,
    CRON:cronKey,FIXTURE:JSON.stringify(fixture)}})
  const [port]=await once(child,'message',{signal:AbortSignal.timeout(10000)})
  url='http://127.0.0.1:'+port
}
async function configure(next){
  const done=once(child,'message')
  child.send(next)
  await done
}
async function stop(){
  if(!child?.connected)return
  const exited=once(child,'exit')
  child.disconnect()
  await exited
}
async function send(id,i,edit={},suffix='',offset=0){
  const now=Math.floor(Date.now()/1000)
  const body=JSON.stringify({id:'evt_'+id,object:'event',livemode:false,api_version:'2026-12-16.endive',
    type:'invoice.paid',created:now,data:{object:invoice(i)},...edit})
  const t=now+offset
  const mac=createHmac('sha256',secret).update(t+'.'+body).digest('hex')
  return (await fetch(url+'/api/stripe',{method:'POST',headers:{'stripe-signature':'t='+t+',v1='+mac},
    body:body+suffix})).status
}
const first=async q=>(await sql(q))[0]
const observe=async(q,value)=>{
  for(let i=0;i<80;i++){
    if(Object.values(await first(q)??{})[0]===value)return
    await delay(100)
  }
  throw Error('timeout '+q)
}
try{
  const {ok}=await first("SELECT current_database()='sandbox_qa' AND current_user='synthetic' AND to_regnamespace('stripe_qa') IS NULL AS ok")
  assert.equal(ok,true)
  await sql(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
  await sql(readFileSync(new URL('../crm.sql',import.meta.url),'utf8'))
  await exerciseCRM('free',false)
  await sql("ALTER ROLE lh_sandbox_worker LOGIN PASSWORD '"+password+"'")
  const data={account:'acct_A',customer:'cus_A',subscription:'sub_A',price:'price_A',invoice:'in_1',period:start+86400,cancel:false}
  const transfer=b=>register(store(db),mock(state),'acct_A',b)
  await assert.rejects(transfer({...data,account:'acct_B'}))
  await assert.rejects(transfer({...data,invoice:'in_3'}))
  await transfer(data)
  await exerciseCRM('starter',true)
  await assert.rejects(transfer(data))
  assert.equal((await first('SELECT count(*)::int AS n FROM stripe_qa.binding')).n,1)
  await launch({start,i:2,offline:true})
  assert.equal(await send('disabled',2),503)
  await sql('UPDATE stripe_qa.binding SET paused=false')
  assert.equal((await fetch(url+'/api/reconcile')).status,404)
  assert.equal(await send('tamper',2,{},' '),400)
  assert.equal(await send('old',2,{},'',-360),400)
  assert.equal(await send('live',2,{livemode:true}),400)
  assert.equal(await send('connect',2,{account:'acct_B'}),400)
  assert.equal(await send('context',2,{context:'acct_B'}),400)
  const foreign={...invoice(2),parent:{type:'subscription_details',subscription_details:{subscription:'sub_B'}}}
  assert.equal(await send('foreignSub',2,{data:{object:foreign}}),400)
  assert.equal(await send('foreignCharge',2,{type:'charge.refunded',data:{object:{
    id:'ch_B',object:'charge',customer:'cus_B',livemode:false,amount_refunded:1000}}}),400)
  assert.equal(await send('foreign',2,{data:{object:{...invoice(2),customer:'cus_B'}}}),400)
  assert.equal(await send('wrongsub',2,{data:{object:invoice(2),created:1},created:1}),400)
  assert.equal((await first('SELECT count(*)::int AS n FROM stripe_qa.inbox')).n,0)
  assert.deepEqual(await Promise.all([send('renew',2),send('renew',2)]),[204,204])
  assert.equal(await send('renew',1),400)
  assert.deepEqual(await first("SELECT count(*)::int AS n FROM stripe_qa.inbox WHERE status='pending'"),{n:1})
  assert.equal((await first('SELECT revision FROM stripe_qa.binding')).revision,0)
  await stop()
  await launch({start,i:2,cron:true})
  await observe("SELECT status FROM stripe_qa.inbox WHERE id='evt_renew'",'done')
  await observe('SELECT revision FROM stripe_qa.binding',1)
  assert.equal(await send('risk',2,{type:'charge.dispute.created',data:{object:{
    object:'dispute',id:'dp_B',livemode:false,charge:'ch_B'}}}),204)
  await observe("SELECT status FROM stripe_qa.inbox WHERE id='evt_risk'",'rejected')
  assert.equal(await send('renew',2),204)
  assert.equal(await send('late',1),204)
  await observe("SELECT result FROM stripe_qa.receipt WHERE id='evt_late'",'historical')
  assert.equal((await first('SELECT invoice FROM stripe_qa.binding')).invoice,'in_2')
  await configure({cron:false,i:3})
  assert.equal(await send('background',3),204)
  await observe("SELECT status FROM stripe_qa.inbox WHERE id='evt_background'",'done')
  await configure({cron:true,i:4,cancel:true})
  await observe('SELECT invoice FROM stripe_qa.binding','in_4')
  assert.deepEqual(await first('SELECT "cancelAtPeriodEnd" AS cancel FROM stripe_qa.contract'),{cancel:true})
  const before=await first('SELECT last_success AS t FROM stripe_qa.health')
  await delay(700)
  const after=await first('SELECT last_success AS t FROM stripe_qa.health')
  assert.ok(after.t>before.t)
  assert.equal((await first('SELECT count(*)::int AS n FROM stripe_qa.receipt')).n,4)
  await configure({i:5,amount:1100})
  assert.equal(await send('unknown',5),204)
  await observe("SELECT status FROM stripe_qa.inbox WHERE id='evt_unknown'",'review')
  await observe('SELECT needs_review FROM stripe_qa.health',true)
  assert.equal((await first('SELECT invoice FROM stripe_qa.binding')).invoice,'in_4')
  await sql('UPDATE stripe_qa.binding SET paused=true')
  assert.equal(await send('disabled',5),503)
  await stop()
  await sql('UPDATE stripe_qa.binding SET paused=false')
  const deno=process.platform==='win32'?'node_modules/deno/deno.exe':'node_modules/.bin/deno'
  execFileSync(deno,['run','--no-lock','--node-modules-dir=none','--allow-env','--allow-net=127.0.0.1:55496',
    '--allow-read=./edge-out','test/edge.mjs'],{stdio:'inherit',timeout:45000,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,LOCALAPPDATA:process.env.LOCALAPPDATA,
      USERPROFILE:process.env.USERPROFILE,HOME:process.env.HOME,START:String(start),WORKER_PASSWORD:password}})
  assert.equal((await first("SELECT count(*)::int AS n FROM stripe_qa.receipt r JOIN stripe_qa.inbox i ON i.id=r.id JOIN stripe_crm.access_check a ON a.id=r.organization WHERE i.id='evt_fixtureCancel' AND i.status='done' AND a.plan='free' AND r.result='canceled'")).n,1)
  await exerciseCRM('free',false)
  await sql('UPDATE stripe_qa.binding SET paused=true')
  console.log('PRISMA_CLIENT_51_ROLLBACK_PASS Free blocked, Starter insert, canceled blocked')
  console.log('SANDBOX_AUTOMATION_PASS signed HTTP, isolation, outage, restart, duplicate, historical, background, missed invoice, review, pause')
}finally{
  await stop()
  await crm.$disconnect()
  await db.end()
}
