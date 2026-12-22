import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHmac} from 'node:crypto'
import {PrismaClient} from '@prisma/client'
import {stripeSandbox} from '../src/lib/stripeSandbox.ts'
const url=new URL(process.env.LEAD_ASSIGNMENT_QA_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.ok(url.port && url.port!=='5432')
assert.equal(url.pathname,'/lead_assignment_qa')
assert.equal(url.search+url.hash,'')
const db=new PrismaClient({datasourceUrl:url.href})
const orgs=[]
try {
  for(let i=0;i<2;i++){
    const org=await db.organization.create({data:{name:'Synthetic Stripe',slug:'stripe-qa-'+randomUUID(),plan:'free'}})
    orgs.push(org.id)
  }
  const [a,b]=orgs
  const user=await db.user.create({data:{role:'admin',name:'Synthetic',organizationId:a,email:randomUUID()+'@example.test',password:'disabled'}})
  const actor={id:user.id,organizationId:a,sessionVersion:user.sessionVersion}
  const cfg={organization:a,reference:randomBytes(16).toString('hex'),apiKey:'sk_test_'+randomBytes(24).toString('hex'),
    webhookSecret:'whsec_'+randomBytes(32).toString('hex'),origin:'http://127.0.0.1:3119',
    offers:{starter:{price:'price_SyntheticA',grosz:1000},pro:{price:'price_SyntheticB',grosz:2000}}}
  const details={subscription_details:{subscription:'sub_Synthetic'}}
  const invoice={object:'invoice',id:'in_First',livemode:false,status:'paid',customer:'cus_Synthetic',parent:details,currency:'pln',amount_paid:1000,amount_remaining:0}
  const item={price:{id:cfg.offers.starter.price,unit_amount:1000,currency:'pln',recurring:{interval:'month',interval_count:1}},
    quantity:1,current_period_end:Math.floor(Date.now()/1000)+86400*30}
  const sub={object:'subscription',id:'sub_Synthetic',customer:invoice.customer,metadata:{order:cfg.reference,plan:'starter'},
    livemode:false,latest_invoice:invoice,items:{data:[item],has_more:false},status:'active'}
  let attempts=0, key
  const mock=async (target,init)=>{
    attempts++
    assert.equal(init.redirect,'error')
    assert.equal(init.headers['Stripe-Version'],'2025-03-31.basil')
    if(init.method==='POST'){
      assert.equal(target,'https://api.stripe.com/v1/checkout/sessions')
      assert.equal(init.body.get('line_items[0][price]'),cfg.offers.starter.price)
      assert.equal(init.body.get('subscription_data[metadata][order]'),cfg.reference)
      assert.ok(!init.body.toString().includes(user.email) && !init.body.toString().includes(a))
      key??=init.headers['Idempotency-Key']
      assert.ok(key && init.headers['Idempotency-Key']===key)
      return Response.json({id:'cs_test_Synthetic',livemode:false,status:'open',mode:'subscription',client_reference_id:cfg.reference,url:'https://checkout.stripe.com/c/pay/cs_test_Synthetic'})
    }
    assert.equal(target,'https://api.stripe.com/v1/subscriptions/sub_Synthetic?expand%5B%5D=latest_invoice')
    return Response.json(sub)
  }
  const api=stripeSandbox(db,cfg,mock)
  assert.doesNotThrow(()=>stripeSandbox(db,{...cfg,apiKey:cfg.apiKey.replace('sk_test_', 'rk_test_')},mock))
  assert.throws(()=>stripeSandbox(db,{...cfg,apiKey:cfg.apiKey.replace('sk_test_', 'rk_live_')},mock))
  assert.throws(()=>stripeSandbox(db,{...cfg,apiKey:'live-disabled'},mock))
  await assert.rejects(api.checkout({...actor,organizationId:b},'starter'))
  await assert.rejects(api.checkout({...actor,sessionVersion:99},'starter'))
  await assert.rejects(api.checkout(actor,'manual'))
  await db.user.update({where:{id:user.id},data:{restrictedAccess:true}})
  await assert.rejects(api.checkout(actor,'starter'))
  await db.user.update({where:{id:user.id},data:{restrictedAccess:false}})
  assert.equal(attempts,0)
  assert.equal(await api.checkout(actor,'starter'),await api.checkout(actor,'starter'))
  const session={object:'checkout.session',id:'cs_test_Synthetic',mode:'subscription',customer:sub.customer,client_reference_id:cfg.reference,
    subscription:sub.id,invoice:invoice.id,payment_status:'paid',amount_total:1000,currency:'pln'}
  const event={object:'event',livemode:false,api_version:'2025-03-31.basil',type:'checkout.session.completed',data:{object:session}}
  function send(e=event,offset=0,tamper=false){
    const t=Math.floor(Date.now()/1000)+offset,raw=Buffer.from(JSON.stringify(e))
    const mac=createHmac('sha256',cfg.webhookSecret).update(t+'.').update(raw).digest('hex')
    return api.notify(tamper?Buffer.concat([raw,Buffer.from(' ')]):raw,'t='+t+',v1='+mac)
  }
  const read=id=>db.organization.findUniqueOrThrow({where:{id}})
  await assert.rejects(send(event,0,true))
  await assert.rejects(send(event,-601))
  await assert.rejects(send({...event,livemode:true}))
  await assert.rejects(send({...event,data:{object:{...session,client_reference_id:b}}}))
  assert.equal(await send({...event,data:{object:{...session,payment_status:'unpaid'}}}),'pending')
  invoice.amount_paid=990
  await assert.rejects(send())
  invoice.amount_paid=1000
  item.price.currency='eur'
  await assert.rejects(send())
  item.price.currency='pln'
  assert.equal((await read(a)).plan,'free')
  assert.deepEqual((await Promise.all([send(),send()])).sort(),['applied','duplicate'])
  assert.equal((await read(a)).plan,'starter')
  await assert.rejects(api.checkout(actor,'starter'))
  const previous=structuredClone(invoice)
  invoice.id='in_Second'
  item.current_period_end+=86400*30
  const renewal={...event,type:'invoice.paid',data:{object:invoice}}
  assert.equal(await send(renewal),'applied')
  assert.equal(await send(renewal),'duplicate')
  assert.equal(await send({...renewal,data:{object:previous}}),'superseded')
  assert.equal((await read(a)).currentPeriodEndsAt.getTime(),item.current_period_end*1000)
  assert.equal((await read(b)).plan,'free')
  console.log('STRIPE_FIXTURE_PASS PostgreSQL, tenant, restricted role, no upgrade on redirect, amount, currency, signed raw bytes, duplicate race, renewal, stale invoice. No provider calls.')
} finally {
  for(const id of orgs) await db.organization.delete({where:{id}})
  await db.$disconnect()
}
