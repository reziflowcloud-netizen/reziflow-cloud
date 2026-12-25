import assert from 'node:assert/strict'
import {createHmac,randomBytes} from 'node:crypto'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {PrismaClient} from '@prisma/client'
import {isolatedLifecycle,lifecycleEndpoint} from '../src/lib/stripeLifecycle.ts'

const raw=process.env.DATABASE_URL??''
assert.ok(/^postgresql:\/\/synthetic:[A-Za-z0-9-]+@127\.0\.0\.1:[0-9]{4,5}\/legalhub_webhook_qa$/.test(raw))
assert.notEqual(new URL(raw).port,'5432')
const db=new PrismaClient({datasourceUrl:raw,log:[]})
const now=Math.floor(Date.now()/1000),month=30*86400
const secret='whsec_'+randomBytes(24).toString('hex')
const prefix='stripe-fixture-'+randomBytes(8).toString('hex')
const org=name=>prefix+'-'+name
const period=t=>new Date(t*1000)
const list=item=>({object:'list',has_more:false,data:[item]})
const obj=(object,id,extra={})=>({object,id,livemode:false,...extra})
const invoice=(i,c='A')=>obj('invoice','in_'+i,{created:now-(6-i)*month,customer:'cus_'+c,
  parent:{type:'subscription_details',subscription_details:{subscription:'sub_'+c}},
  status:'paid',collection_method:'charge_automatically',amount_due:1000,amount_paid:1000,amount_remaining:0,currency:'pln'})
const charge=(i,r=0)=>obj('charge','ch_'+i,{customer:'cus_A',payment_intent:'pi_'+i,paid:true,
  amount:1000,amount_refunded:r,refunded:r===1000,currency:'pln'})
const sub=(i,status='active',cancel=false)=>obj('subscription','sub_A',{customer:'cus_A',status,
  cancel_at_period_end:cancel,latest_invoice:invoice(i),items:list({current_period_end:now+month*i,quantity:1,
    price:obj('price','price_A',{unit_amount:1000,currency:'pln',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})})})
const payment=i=>obj('invoice_payment','inpay_'+i,{invoice:'in_'+i,status:'paid',amount_paid:1000,currency:'pln',
  payment:{type:'payment_intent',payment_intent:'pi_'+i}})
let current=sub(2), refund=0, reads=0, offline=false
async function read(path){
  reads++
  if(offline)throw Error('offline')
  if(path==='subscriptions/sub_A?expand[]=latest_invoice')return structuredClone(current)
  const i=Number(path.match(/(?:pi|in|ch)_(\d+)/)?.[1])
  assert.ok(i)
  if(path==='invoice_payments?invoice=in_'+i+'&status=paid'||path==='invoice_payments?status=paid&payment[type]=payment_intent&payment[payment_intent]=pi_'+i)return list(payment(i))
  if(path==='payment_intents/pi_'+i+'?expand[]=latest_charge')return obj('payment_intent','pi_'+i,{customer:'cus_A',status:'succeeded',latest_charge:charge(i,refund)})
  if(path==='charges/ch_'+i)return charge(i,i===3&&current.latest_invoice.id==='in_4'?1000:refund)
  if(path==='invoices/in_'+i)return invoice(i)
  throw Error('unrecognized mock read')
}
const api=lifecycleEndpoint(db,read,secret)
function event(key,type='invoice.paid',data=invoice(2)){
  return obj('event','evt_'+key,{type,created:now,api_version:'2026-10-28.endive',data:{object:data}})
}
function request(e,delta=0,alter=false){
  const body=JSON.stringify(e),t=Math.floor(Date.now()/1000)+delta
  const mac=createHmac('sha256',secret).update(t+'.'+body).digest('hex')
  return new Request('http://127.0.0.1:3186/api/webhooks/stripe-lifecycle',{method:'POST',
    headers:{host:'127.0.0.1:3186','stripe-signature':'t='+t+',v1='+mac},body:body+(alter?' ':'')})
}
const deliver=async(e,expected=204,endpoint=api)=>{
  const response=await endpoint(request(e))
  assert.equal(response.status,expected,e.id)
}
const inspect=async name=>db.organization.findUniqueOrThrow({where:{id:org(name)}})
const ledger=async()=> (await db.$queryRaw`SELECT revision,review,refunded FROM stripe_qa.binding WHERE organization=${org('A')}`)[0]
const receipts=async()=> (await db.$queryRaw`SELECT count(*)::int AS n FROM stripe_qa.receipt WHERE organization=${org('A')}`)[0].n
const server=createServer(async(req,res)=>{
  try{assert.equal(req.method,'GET');assert.ok(req.url.startsWith('/v1/'));res.end(JSON.stringify(await read(req.url.slice(4))))}
  catch{res.writeHead(500);res.end()}
})
try {
  assert.deepEqual(await db.$queryRaw`SELECT current_database() AS name,current_user AS role`,[{name:'legalhub_webhook_qa',role:'synthetic'}])
  for(const sql of readFileSync(new URL('./stripe-lifecycle.sql',import.meta.url),'utf8').split(';').filter(v=>v.trim()))await db.$executeRawUnsafe(sql)
  for(const c of ['A','B']){
    await db.organization.create({data:{id:org(c),slug:org(c),name:org(c),status:'active',plan:'starter',
      billingProvider:'stripe',billingCustomerId:'cus_'+c,billingSubscriptionId:'sub_'+c,billingPriceId:'price_'+c,
      billingStatus:'active',currentPeriodEndsAt:period(now+month)}})
    await db.$executeRaw`INSERT INTO stripe_qa.binding(organization,customer,subscription,price,plan,amount,currency)
      VALUES (${org(c)},${'cus_'+c},${'sub_'+c},${'price_'+c},'starter',1000,'pln')`
  }
  const other=await inspect('B')
  const paid=event('renew')
  delete process.env.STRIPE_LIFECYCLE_MODE
  assert.equal((await isolatedLifecycle(db,request(paid))).status,404)
  process.env.STRIPE_LIFECYCLE_MODE='isolated-local'
  process.env.STRIPE_LIFECYCLE_QA_SECRET=secret
  process.env.VERCEL='1'
  assert.equal((await isolatedLifecycle(db,request(paid))).status,404)
  delete process.env.VERCEL
  for(const r of [request(paid,0,true),request(paid,-301),request(paid,600)])assert.equal((await api(r)).status,400)
  assert.equal((await api(request({x:'a'.repeat(262145)}))).status,413)
  await deliver({...paid,livemode:true},400)
  await deliver({...paid,account:'acct_TEST'},400)
  await deliver({...paid,api_version:'2019-01-01'},400)
  await deliver(event('checkout','checkout.session.completed'))
  await deliver(event('foreign','invoice.paid',{...invoice(2),customer:'cus_B'}),400)
  await deliver(event('unbound','invoice.paid',invoice(2,'C')),400)
  assert.equal(reads,0)
  assert.equal(await receipts(),0)
  await new Promise((ok,no)=>server.once('error',no).listen(3187,'127.0.0.1',ok))
  await deliver(paid,204,r=>isolatedLifecycle(db,r))
  assert.deepEqual((await inspect('A')).currentPeriodEndsAt,period(now+month*2))
  await Promise.all(Array.from({length:5},()=>deliver(paid)))
  assert.equal((await ledger()).revision,1)
  await deliver({...paid,data:{object:invoice(2,'B')}},400)
  console.log('STRIPE_SIGNED_RAW_OFF_TENANT_RENEWAL_PASS')
  await deliver(event('recovery','invoice.paid',invoice(3)),503)
  current=sub(3,'past_due')
  current.latest_invoice.status='open'
  await deliver(event('late','invoice.payment_failed',invoice(3)))
  await deliver(event('older','invoice.paid',invoice(2)))
  assert.equal((await inspect('A')).billingStatus,'past_due')
  assert.deepEqual((await inspect('A')).currentPeriodEndsAt,period(now+month*2))
  await deliver(event('recovery','invoice.paid',invoice(3)),503)
  current=sub(3)
  offline=true
  await deliver(event('recovery'),503)
  offline=false
  await deliver(event('recovery','invoice.paid',invoice(3)))
  assert.equal((await inspect('A')).billingStatus,'active')
  assert.deepEqual((await inspect('A')).currentPeriodEndsAt,period(now+month*3))
  await deliver(event('oldFailure','invoice.payment_failed',invoice(2)))
  assert.equal((await inspect('A')).billingStatus,'active')
  current=sub(3,'active',true)
  await deliver(event('cancelLater','customer.subscription.updated',current))
  assert.equal((await inspect('A')).cancelAtPeriodEnd,true)
  current=sub(3)
  await deliver(event('undo','customer.subscription.updated',current))
  assert.equal((await inspect('A')).cancelAtPeriodEnd,false)
  await deliver(event('partial','charge.refunded',charge(3,250)),503)
  refund=250
  await deliver(event('partial','charge.refunded',charge(3,250)))
  assert.equal((await ledger()).refunded,250)
  assert.equal((await inspect('A')).billingStatus,'active')
  refund=1000
  await deliver(event('full','charge.refunded',charge(3,1000)))
  await deliver(event('paidReplay','invoice.paid',invoice(3)))
  assert.equal((await ledger()).refunded,1000)
  assert.equal((await inspect('A')).billingStatus,'past_due')
  current=sub(4)
  refund=0
  await deliver(event('paidNext','invoice.paid',invoice(4)))
  await deliver(event('oldRefund','charge.refunded',charge(3,1000)))
  await deliver(event('dispute','charge.dispute.created',obj('dispute','dp_4',{charge:'ch_4'})))
  await deliver(event('warning','radar.early_fraud_warning.created',obj('radar.early_fraud_warning','issfr_4',{charge:'ch_4'})))
  assert.equal((await inspect('A')).billingStatus,'active')
  assert.equal((await ledger()).review,true)
  assert.equal((await ledger()).refunded,0)
  console.log('STRIPE_ARREARS_RECOVERY_CANCEL_REFUND_RISK_PASS')
  const same=event('simultaneous','invoice.paid',invoice(4))
  const count=await receipts()
  await Promise.all([deliver(same),deliver(same),deliver(same)])
  assert.equal(await receipts(),count+1)
  const before=await ledger()
  current.items.data[0].price.id='price_B'
  await deliver(event('wrongPrice'),400)
  current=sub(4)
  await deliver(event('wrongCustomer'),400, lifecycleEndpoint(db,async path=>({...await read(path),customer:'cus_B'}),secret))
  assert.deepEqual(await ledger(),before)
  let resume,started
  const pause=new Promise(ok=>{resume=ok})
  const entered=new Promise(ok=>{started=ok})
  const stale=lifecycleEndpoint(db,async path=>{
    const value=await read(path)
    if(path.startsWith('subscriptions/')){started();await pause}
    return value
  },secret)
  const pending=deliver(event('delayed','invoice.paid',invoice(4)),503,stale)
  await entered
  await deliver(event('deleted','customer.subscription.deleted',sub(4,'canceled')),503)
  current=sub(4,'canceled')
  await deliver(event('deleted','customer.subscription.deleted',current))
  resume()
  await pending
  assert.equal(await receipts(),count+2)
  await deliver(event('delayed','invoice.paid',invoice(4)))
  current=sub(5)
  await deliver(event('resurrect'),503)
  assert.equal((await inspect('A')).billingStatus,'canceled')
  assert.equal((await inspect('A')).cancelAtPeriodEnd,false)
  assert.deepEqual((await inspect('A')).currentPeriodEndsAt,period(now+month*4))
  assert.deepEqual(await inspect('B'),other)
  assert.equal((await ledger()).revision,await receipts())
  console.log('STRIPE_CONCURRENCY_ROLLBACK_REPLAY_PASS',await receipts())
} finally {
  server.close()
  await db.$disconnect()
}
