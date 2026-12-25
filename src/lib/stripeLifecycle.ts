import { createHmac, timingSafeEqual } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'

// Continuation of #53 after activation. No Checkout, provider API key, or live transport.
const eventObjects = new Map([
  ['invoice.paid','invoice'], ['invoice.payment_failed','invoice'],
  ['customer.subscription.created','subscription'], ['customer.subscription.updated','subscription'],
  ['customer.subscription.deleted','subscription'], ['charge.refunded','charge'],
  ['charge.dispute.created','dispute'], ['radar.early_fraud_warning.created','radar.early_fraud_warning'],
])
type Binding = {
  organization: string; customer: string; subscription: string; price: string
  plan: 'starter'|'pro'; amount: number; currency: string; revision: number
  status: string; period: Date; invoice: string|null; refunded: number
}
type Read = (path: string) => Promise<unknown>
class Invalid extends Error {}
function check(ok: unknown): asserts ok { if (!ok) throw new Invalid() }
function record(x: unknown): Record<string, unknown> {
  check(x && typeof x==='object' && !Array.isArray(x))
  return x as Record<string,unknown>
}
function id(value: unknown, prefix: string) {
  check(typeof value==='string' && value.startsWith(prefix+'_') && /^[a-zA-Z0-9]{1,128}$/.test(value.slice(prefix.length+1)))
  return value
}
function single(list: unknown) {
  const page=record(list)
  check(page.object==='list' && page.has_more===false && Array.isArray(page.data) && page.data.length===1)
  return record(page.data[0])
}
function object(value:unknown,kind:string){
  const item=record(value)
  check(item.object===kind && item.livemode===false)
  return item
}
function verify(raw:Buffer,signature:string,secret:string) {
  check(signature.length<4096 && raw.length>0 && raw.length<=262144)
  const parts=signature.split(',').map(p=>p.trim())
  const timestamps=parts.filter(p=>p.startsWith('t='))
  check(timestamps.length===1 && /^t=\d{10}$/.test(timestamps[0]))
  const timestamp=Number(timestamps[0].slice(2))
  check(Math.abs(Math.floor(Date.now()/1000)-timestamp)<=300)
  const mac=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest()
  check(parts.some(p=>/^v1=[a-f0-9]{64}$/.test(p)&&timingSafeEqual(mac,Buffer.from(p.slice(3),'hex'))))
  let payload:unknown
  try { payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) } catch {throw new Invalid()}
  const event=object(payload,'event')
  check(!event.account && !event.context && ['2026-10-28.endive','2026-12-16.endive'].includes(String(event.api_version)))
  const key=id(event.id,'evt'),type=event.type
  check(typeof type==='string')
  const kind=eventObjects.get(type)
  if(!kind)return null
  return {key,type,kind,data:object(record(event.data).object,kind)}
}
function invoiceCreated(invoice:Record<string,unknown>) {
  const created=invoice.created
  check(typeof created==='number' && Number.isSafeInteger(created) && created>0)
  return created
}
function invoiceSub(invoice:Record<string,unknown>) {
  const parent=record(invoice.parent)
  check(parent.type==='subscription_details')
  return id(record(parent.subscription_details).subscription,'sub')
}

// Resolve risk events through the original payment, including refunds on older invoices.
async function resolve(event:NonNullable<ReturnType<typeof verify>>,read:Read) {
  const {kind,data}=event
  if(kind==='subscription')return {sub:id(data.id,'sub'),customer:id(data.customer,'cus')}
  if(kind==='invoice')return {sub:invoiceSub(data),customer:id(data.customer,'cus'),invoice:id(data.id,'in'),created:invoiceCreated(data)}
  const cid=id(kind==='charge'?data.id:data.charge,'ch')
  const charge=object(await read('charges/'+cid),'charge')
  check(charge.id===cid && (kind!=='charge'||data.customer===charge.customer))
  if(kind==='charge'){
    const refunded=data.amount_refunded
    check(typeof refunded==='number' && Number.isSafeInteger(refunded) && refunded>0)
    if(typeof charge.amount_refunded!=='number'||charge.amount_refunded<refunded)throw Error('REFUND_NOT_VISIBLE')
  }
  const pi=id(charge.payment_intent,'pi')
  const payment=object(single(await read('invoice_payments?status=paid&payment[type]=payment_intent&payment[payment_intent]='+pi)),'invoice_payment')
  check(payment.status==='paid' && record(payment.payment).type==='payment_intent' && record(payment.payment).payment_intent===pi)
  const iid=id(payment.invoice,'in')
  const invoice=object(await read('invoices/'+iid),'invoice')
  check(invoice.id===iid && invoice.customer===charge.customer && invoice.status==='paid')
  return {sub:invoiceSub(invoice),customer:id(charge.customer,'cus'),invoice:iid,charge:cid,created:invoiceCreated(invoice)}
}

// The webhook is a trigger. Neither delivery order nor event.created grants access.
async function reconcile(b:Binding,read:Read,now:number) {
  const sub=object(await read('subscriptions/'+b.subscription+'?expand[]=latest_invoice'),'subscription')
  check(sub.id===b.subscription && sub.customer===b.customer && !sub.pause_collection && typeof sub.cancel_at_period_end==='boolean')
  const item=single(sub.items),price=object(item.price,'price'),recurring=record(price.recurring)
  check(item.quantity===1 && price.id===b.price && price.currency===b.currency && price.unit_amount===b.amount &&
    recurring.interval==='month' && recurring.interval_count===1 && recurring.usage_type==='licensed')
  const inv=object(sub.latest_invoice,'invoice'),invoice=id(inv.id,'in')
  check(invoiceSub(inv)===b.subscription && inv.customer===b.customer && inv.currency===b.currency &&
    inv.amount_due===b.amount && inv.collection_method==='charge_automatically')
  const terminal=sub.status==='canceled'
  if(b.status==='canceled' && !terminal) throw Error('TERMINAL_SUBSCRIPTION')
  if(terminal || sub.status==='past_due' || sub.status==='unpaid'){
    return {invoice,created:invoiceCreated(inv),status:terminal?'canceled':'past_due',period:b.period,cancel:!terminal&&sub.cancel_at_period_end,
      refund:invoice===b.invoice?b.refunded:0}
  }
  check(sub.status==='active' && inv.status==='paid' && inv.amount_paid===b.amount && inv.amount_remaining===0)
  const end=item.current_period_end
  check(typeof end==='number' && Number.isSafeInteger(end) && end>now && end*1000>=b.period.getTime())
  const payment=object(single(await read('invoice_payments?invoice='+invoice+'&status=paid')),'invoice_payment')
  check(payment.invoice===invoice && payment.status==='paid' && payment.amount_paid===b.amount &&
    payment.currency===b.currency && record(payment.payment).type==='payment_intent')
  const pid=id(record(payment.payment).payment_intent,'pi')
  const intent=object(await read('payment_intents/'+pid+'?expand[]=latest_charge'),'payment_intent')
  const charge=object(intent.latest_charge,'charge')
  const cid=id(charge.id,'ch')
  check(intent.id===pid && intent.customer===b.customer && intent.status==='succeeded' && charge.customer===b.customer &&
    charge.payment_intent===pid && charge.paid===true && charge.amount===b.amount && charge.currency===b.currency)
  const refund=charge.amount_refunded
  check(typeof refund==='number' && Number.isSafeInteger(refund) && refund>=0 && refund<=b.amount &&
    charge.refunded===(refund===b.amount))
  if(invoice===b.invoice && refund<b.refunded)throw Error('STALE_REFUND')
  const full=refund===b.amount
  return {invoice,created:invoiceCreated(inv),status:full?'past_due':'active',period:full?b.period:new Date(end*1000),
    cancel:sub.cancel_at_period_end,refund,charge:cid}
}

// Compare-and-swap around remote reads. No network I/O while holding a row lock.
async function processEvent(db:PrismaClient,read:Read,event:NonNullable<ReturnType<typeof verify>>) {
  const {key,type}=event
  const source=await resolve(event,read)
  const {sub,customer}=source
  const [b]=await db.$queryRaw<Binding[]>`
    SELECT b.*, o."billingStatus" AS status, o."currentPeriodEndsAt" AS period
    FROM stripe_qa.binding b JOIN public."Organization" o ON o.id=b.organization
    WHERE b.subscription=${sub} AND b.customer=${customer} AND o."billingProvider"='stripe'
      AND o."billingCustomerId"=b.customer AND o."billingSubscriptionId"=b.subscription
      AND o."billingPriceId"=b.price AND o.plan=b.plan AND o.status='active'`
  check(b && b.organization.startsWith('stripe-fixture-') && b.period instanceof Date)
  const duplicate=async()=>{
    const [existing]=await db.$queryRaw<{same:boolean}[]>`
      SELECT organization=${b.organization} AND subscription=${sub} AND type=${type} AS same
      FROM stripe_qa.receipt WHERE id=${key}`
    if(existing)check(existing.same)
    return Boolean(existing)
  }
  if(await duplicate())return 'duplicate'
  const state=await reconcile(b,read,Math.floor(Date.now()/1000))
  const historical=source.invoice && source.invoice!==state.invoice
  if(!historical && source.charge && state.charge)check(source.charge===state.charge)
  // A new invoice can be delivered before the subscription read reflects it.
  // Never acknowledge that event as a historical invoice or swallow a delayed refund.
  if(historical && source.created!==undefined && source.created>=state.created)throw Error('INVOICE_NOT_VISIBLE')
  if(type==='customer.subscription.deleted' && state.status!=='canceled')throw Error('CANCELLATION_NOT_VISIBLE')
  if(!historical && type==='invoice.paid' && state.status==='past_due' && !state.refund)throw Error('PAYMENT_NOT_VISIBLE')
  if(!historical && type==='charge.refunded' && state.charge && state.refund<Number(event.data.amount_refunded))throw Error('REFUND_NOT_VISIBLE')
  const review=Boolean(source.charge || state.refund)
  const result=historical?'historical':state.refund===b.amount?'refunded':state.refund?'partial_refund':state.status
  return db.$transaction(async tx=>{
    const inserted=await tx.$executeRaw`
      INSERT INTO stripe_qa.receipt (id,organization,subscription,type,invoice,result)
      VALUES (${key},${b.organization},${sub},${type},${source.invoice??state.invoice},${result})
      ON CONFLICT (id) DO NOTHING`
    if(!inserted){
      const [match]=await tx.$queryRaw<unknown[]>`SELECT 1 FROM stripe_qa.receipt WHERE id=${key} AND
        organization=${b.organization} AND subscription=${sub} AND type=${type}`
      check(match)
      return 'duplicate'
    }
    const changed=await tx.$executeRaw`
      UPDATE stripe_qa.binding SET revision=revision+1, invoice=${state.invoice}, refunded=${state.refund},
        review=review OR ${review}
      WHERE organization=${b.organization} AND customer=${customer} AND subscription=${sub}
        AND revision=${b.revision} AND price=${b.price} AND amount=${b.amount} AND currency=${b.currency} AND plan=${b.plan}`
    if(changed!==1)throw Error('RETRY')
    const row=await tx.organization.updateMany({
      where:{id:b.organization,status:'active',plan:b.plan,billingProvider:'stripe',billingCustomerId:customer,
        billingSubscriptionId:sub,billingPriceId:b.price,billingStatus:b.status,currentPeriodEndsAt:b.period},
      data:{billingStatus:state.status,currentPeriodEndsAt:state.period,cancelAtPeriodEnd:state.cancel}
    })
    if(row.count!==1)throw Error('RETRY')
    return result
  })
}

export function lifecycleEndpoint(db:PrismaClient,read:Read,secret:string) {
  return async(request:Request)=>{
    if(request.method!=='POST'||!/^whsec_[A-Za-z0-9]{32,}$/.test(secret))return new Response(null,{status:404})
    const signature=request.headers.get('stripe-signature')
    if(!signature || !request.body)return new Response(null,{status:400})
    const reader=request.body.getReader()
    try {
      const chunks:Buffer[]=[]
      let size=0
      for(;;){
        const {value,done}=await reader.read()
        if(done)break
        size+=value.length
        if(size>262144){await reader.cancel();return new Response(null,{status:413})}
        chunks.push(Buffer.from(value))
      }
      const event=verify(Buffer.concat(chunks),signature,secret)
      if(event)await processEvent(db,read,event)
      return new Response(null,{status:204})
    }catch(error){
      return new Response(null,{status:error instanceof Invalid?400:503})
    }
  }
}

export function isolatedLifecycle(db:PrismaClient,request:Request) {
  const env=process.env
  const url=env.DATABASE_URL||''
  if(env.STRIPE_LIFECYCLE_MODE!=='isolated-local'||env.VERCEL||
    !/^postgresql:\/\/synthetic:[A-Za-z0-9-]+@127\.0\.0\.1:[0-9]{4,5}\/legalhub_webhook_qa$/.test(url)||
    Number(new URL(url).port)===5432||request.headers.get('host')!=='127.0.0.1:3186'){
    return new Response(null,{status:404})
  }
  return lifecycleEndpoint(db,async path=>{
    const response=await fetch('http://127.0.0.1:3187/v1/'+path,{
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2000)
    })
    if(!response.ok)throw Error('READ_FAILED')
    return response.json()
  },env.STRIPE_LIFECYCLE_QA_SECRET||'')(request)
}
