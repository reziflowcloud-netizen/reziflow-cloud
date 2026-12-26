// Historical #53 callback → #93 lifecycle. No Checkout creation or external requests.
import assert from 'node:assert/strict'
import {createHash,createHmac,randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

async function activationModule(){
  const rev='de3adce37acb7e39aaedbaf3b56346e44bc9d445'
  const bytes=execFileSync('git',['show',rev+':src/lib/stripeSandbox.ts'])
  assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),
    '465d6a6d0845ae946cf316674add776a9f77407b')
  const dir=mkdtempSync(join(tmpdir(),'lh-activation-'))
  const file=join(dir,'sandbox.mts')
  try{
    writeFileSync(file,bytes,{flag:'wx'})
    return (await import(pathToFileURL(file))).stripeSandbox
  }finally{unlinkSync(file);rmdirSync(dir)}
}

export async function activateFixture(db,organization,subscription){
  assert.match(organization,/^stripe-fixture-[a-f0-9]{16}-A$/)
  assert(!process.env.VERCEL)
  const stripeSandbox=await activationModule()
  const reference=randomBytes(16).toString('hex')
  const config={organization,reference,origin:'http://127.0.0.1:3186',
    apiKey:'rk_test_'+randomBytes(24).toString('hex'),
    webhookSecret:'whsec_'+randomBytes(24).toString('hex'),
    offers:{starter:{price:'price_A',grosz:1000}},
    binding:{customer:'cus_A',plan:'starter',session:'cs_test_A',onSession:async()=>assert.fail('Checkout forbidden')}}
  const session={id:'cs_test_A',object:'checkout.session',livemode:false,status:'complete',
    mode:'subscription',customer:'cus_A',subscription:'sub_A',payment_status:'paid',
    invoice:'in_1',client_reference_id:reference,currency:'pln',amount_total:1000}
  const sub={...subscription,metadata:{order:reference,plan:'starter'}}
  let getCount=0
  function transport(objects){
    return async (url,options)=>{
      assert.equal(options.method,'GET')
      assert.equal(options.body,undefined)
      assert.equal(options.redirect,'error')
      getCount++
      if(url==='https://api.stripe.com/v1/checkout/sessions/cs_test_A')return Response.json(objects.session)
      if(url==='https://api.stripe.com/v1/subscriptions/sub_A?expand%5B%5D=latest_invoice')return Response.json(objects.sub)
      assert.fail('Unexpected provider read')
    }
  }
  function signed(type,data){
    const t=Math.floor(Date.now()/1000)
    const raw=Buffer.from(JSON.stringify({object:'event',id:'evt_fixture',livemode:false,api_version:'2026-10-28.endive',
      created:t,type,data:{object:data}}))
    return [raw,'t='+t+',v1='+createHmac('sha256',config.webhookSecret).update(t+'.').update(raw).digest('hex')]
  }
  const checkout=signed('checkout.session.completed',session)
  const invoice=signed('invoice.paid',sub.latest_invoice)
  // This fixture owns a single pre-bound synthetic order. No input selects a tenant.
  const accept=(input,objects={session,sub},interrupt=false)=>db.$transaction(async tx=>{
    const result=await stripeSandbox(tx,config,transport(objects)).notify(...input)
    if(result==='applied'){
      if(interrupt)throw Error('INTERRUPTED')
      await tx.$executeRaw`INSERT INTO stripe_qa.binding(organization,customer,subscription,price,plan,amount,currency,invoice)
        VALUES (${organization},'cus_A','sub_A','price_A','starter',1000,'pln','in_1')`
    }
    return result
  })
  const inspect=()=>db.organization.findUniqueOrThrow({where:{id:organization}})
  const free=await inspect()
  assert.equal(free.plan,'free')
  await assert.rejects(accept([Buffer.concat([checkout[0],Buffer.from(' ')]),checkout[1]]),/STRIPE_TEST_REFUSED/)
  assert.equal(getCount,0)
  for(const patch of [{customer:'cus_B'},{livemode:true},{payment_status:'unpaid'},{client_reference_id:'foreign'}]){
    await assert.rejects(accept(checkout,{session:{...session,...patch},sub}),/STRIPE_TEST_REFUSED/)
  }
  await assert.rejects(accept(invoice,{session,sub:{...sub,status:'past_due'}}),/STRIPE_TEST_REFUSED/)
  await assert.rejects(accept(checkout,{session,sub},true),/INTERRUPTED/)
  assert.deepEqual(await inspect(),free)
  assert.deepEqual(await db.$queryRaw`SELECT 1 FROM stripe_qa.binding WHERE organization=${organization}`,[])
  const results=await Promise.all([accept(invoice),accept(checkout),accept(checkout)])
  assert.deepEqual(results.sort(),['applied','duplicate','duplicate'])
  const activated=await inspect()
  assert.equal(activated.plan,'starter')
  assert.equal(activated.billingStatus,'active')
  assert.equal(activated.billingProvider,'stripe')
  assert.equal(activated.billingSubscriptionId,'sub_A')
  assert.equal(activated.currentPeriodEndsAt.getTime(),sub.items.data[0].current_period_end*1000)
  console.log('STRIPE_53_TO_93_PASS synthetic signed callbacks, atomic Free to Starter, single binding, no external traffic')
}
