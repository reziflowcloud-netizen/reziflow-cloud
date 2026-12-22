import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'

export async function activate({db,env,qa,pay,origin,a,b,other}) {
  assert.equal(origin,'http://127.0.0.1:3119')
  const target=new URL(env.DATABASE_URL)
  assert.equal(target.hostname,'127.0.0.1')
  assert.ok(target.port && target.port!=='5432')
  assert.equal(target.pathname,'/lead_assignment_qa')
  assert.equal(target.search+target.hash,'')
  const ddl=readFileSync('tests/stripe-orders-fixture.sql','utf8')
  await db.$executeRawUnsafe(ddl.slice(0,ddl.indexOf('CREATE TABLE')))
  await db.$executeRawUnsafe(ddl.slice(ddl.indexOf('CREATE TABLE')))
  const order=env.STRIPE_FIXTURE_ORDER,customer=env.STRIPE_FIXTURE_CUSTOMER
  const session={object:'checkout.session',id:'cs_test_Isolated',customer,subscription:'sub_Isolated',invoice:'in_Isolated',
    status:'complete',payment_status:'paid',client_reference_id:order,mode:'subscription',amount_total:1000,currency:'pln',livemode:false}
  const item={price:{id:env.STRIPE_FIXTURE_PRICE,currency:'pln',unit_amount:1000,recurring:{interval:'month',interval_count:1}},
    quantity:1,current_period_end:Math.floor(Date.now()/1000)+86400*30}
  const invoice={object:'invoice',id:session.invoice,livemode:false,customer,status:'paid',currency:'pln',amount_paid:1000,amount_due:1000,amount_remaining:0,
    collection_method:'charge_automatically',parent:{type:'subscription_details',subscription_details:{subscription:session.subscription}}}
  const sub={object:'subscription',id:session.subscription,livemode:false,customer,status:'active',metadata:{order,plan:'starter'},
    items:{data:[item],has_more:false},latest_invoice:invoice}
  const redirect='https://checkout.stripe.com/c/pay/cs_test_Isolated'
  const profile={object:'customer',id:customer,email:'fixture@example.test',balance:0,livemode:false}
  const tariff={...item.price,object:'price',active:true,livemode:false,type:'recurring',billing_scheme:'per_unit',
    recurring:{...item.price.recurring,usage_type:'licensed'}}
  const history={object:'list',data:[],has_more:false,url:'/v1/subscriptions'}
  let requests=0, failure, idem,created=0
  const stripe=createServer(async (req,res)=>{
    try{
      requests++
      assert.equal(req.headers.authorization,undefined)
      assert.equal(req.headers['stripe-version'],'2025-03-31.basil')
      let payload
      if(req.method==='POST'){
        created++
        assert.equal(req.url,'/v1/checkout/sessions')
        let text=''
        for await(const part of req)text+=part
        const params=new URLSearchParams(text)
        assert.equal(params.get('customer'),customer)
        assert.equal(params.get('client_reference_id'),order)
        assert.equal(params.get('subscription_data[metadata][order]'),order)
        assert.equal(params.get('subscription_data[metadata][plan]'),'starter')
        assert.equal(params.get('line_items[0][price]'),item.price.id)
        assert.equal(params.get('success_url'),origin+'/settings/billing?checkout=returned')
        assert.ok(!text.includes(a.id) && !text.includes(b.id))
        idem??=req.headers['idempotency-key']
        assert.ok(idem && req.headers['idempotency-key']===idem)
        payload={...session,status:'open',url:redirect}
      } else if(req.url==='/v1/prices/'+env.STRIPE_FIXTURE_PRICE)payload=tariff
      else if(req.url==='/v1/customers/'+customer)payload=profile
      else if(req.url==='/v1/subscriptions?customer='+customer+'&status=all&limit=1')payload=history
      else if(req.url==='/v1/checkout/sessions/'+session.id)payload=session
      else {assert.equal(req.url,'/v1/subscriptions/sub_Isolated?expand%5B%5D=latest_invoice');payload=sub}
      res.setHeader('content-type','application/json')
      res.end(JSON.stringify(payload))
    }catch(error){failure=error;res.writeHead(500).end()}
  })
  await new Promise((ok,fail)=>stripe.once('error',fail).listen(3121,'127.0.0.1',ok))
  try{
    const before=await db.organization.findUniqueOrThrow({where:{id:b.id}})
    const snapshot=async()=> (await (await qa.request.get(origin+'/api/billing')).json()).organization
    const start=async (ctx,source=origin)=>ctx.request.post(origin+'/api/billing/stripe-test',{headers:{Origin:source},maxRedirects:0})
    const activateUrl=origin+'/api/webhooks/stripe-test'
    async function send(object=session,options={}){
      const timestamp=Math.floor(Date.now()/1000)+(options.offset||0)
      const event={object:'event',livemode:false,api_version:options.version??'2026-10-28.endive',type:object.object==='invoice'?'invoice.paid':'checkout.session.completed',data:{object}}
      const body=JSON.stringify(event)
      const sig=createHmac('sha256',env.STRIPE_FIXTURE_SECRET).update(timestamp+'.'+body).digest('hex')
      return fetch(activateUrl,{method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+sig,'Content-Type':'application/json'},body:options.tamper?body+' ':body})
    }
    assert.equal((await snapshot()).plan,'free')
    assert.equal((await start(other)).status(),403)
    assert.equal((await start(qa,'https://foreign.example.test')).status(),403)
    assert.equal(requests,0)
    for(const [object,key,value] of [
      [profile,'email','uncontrolled@example.org'],[profile,'balance',-100],[profile,'livemode',true],
      [tariff,'unit_amount',2000],[tariff,'active',false],[tariff.recurring,'interval','year'],
      [history,'data',[{status:'canceled'}]],[history,'has_more',true]
    ]){
      const saved=object[key]
      object[key]=value
      assert.equal((await start(qa)).status(),503)
      object[key]=saved
      assert.equal(created,0)
      assert.equal((await snapshot()).plan,'free')
    }
    await pay.route('https://checkout.stripe.com/**',r=>r.fulfill({status:200,body:'sandbox boundary'}))
    await pay.goto(origin+'/settings/billing')
    await pay.getByTestId('stripe-sandbox').click()
    await pay.waitForURL(redirect,{timeout:10000})
    assert.equal((await start(qa)).status(),303)
    await pay.goto(origin+'/settings/billing?checkout=returned')
    assert.equal((await snapshot()).plan,'free')
    const count=requests
    assert.equal((await send(session,{tamper:true})).status,400)
    assert.equal((await send(session,{offset:-600})).status,400)
    assert.equal((await send({...session,id:'cs_test_Wrong'})).status,400)
    assert.equal((await send({...session,customer:'cus_Other'})).status,400)
    assert.equal((await send({...session,client_reference_id:b.id})).status,400)
    assert.equal((await send(session,{version:'unreviewed'})).status,400)
    assert.equal(requests,count)
    invoice.parent.type='quote_details'
    assert.equal((await send(invoice)).status,400)
    invoice.parent.type='subscription_details'
    item.price.id='price_Other'
    assert.equal((await send()).status,400)
    item.price.id=env.STRIPE_FIXTURE_PRICE
    assert.equal((await snapshot()).plan,'free')
    const both=await Promise.all([send(),send(session,{version:'2025-03-31.basil'})])
    assert.deepEqual(await Promise.all(both.map(async r=>(await r.json()).result)).then(v=>v.sort()),['applied','duplicate'])
    assert.equal((await snapshot()).plan,'starter')
    assert.equal((await snapshot()).billingStatus,'active')
    assert.equal((await start(qa)).status(),403)
    for(const width of [1440,390]){
      await pay.setViewportSize({width,height:900})
      await pay.reload()
      assert.equal(await pay.getByTestId('stripe-sandbox').count(),0)
      assert.ok((await pay.locator('body').innerText()).includes('Starter'))
    }
    const previous=structuredClone(invoice)
    invoice.id='in_Renewal';item.current_period_end+=30*86400
    assert.equal((await (await send(invoice)).json()).result,'applied')
    assert.equal((await (await send(invoice)).json()).result,'duplicate')
    assert.equal((await (await send(previous)).json()).result,'superseded')
    assert.equal(Date.parse((await snapshot()).currentPeriodEndsAt),item.current_period_end*1000)
    assert.deepEqual(await db.organization.findUniqueOrThrow({where:{id:b.id}}),before)
    if(failure)throw failure
    console.log('STRIPE_AUTO_PASS built UI 1440/390, signed HTTP callback, fresh provider state via loopback, durable session, duplicate race, renewal, stale invoice, isolation')
  }finally{stripe.closeAllConnections();stripe.close()}
}
