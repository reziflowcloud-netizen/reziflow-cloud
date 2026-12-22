import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'

type Database = Pick<PrismaClient, 'user'|'organization'>
type Plan = 'starter'|'pro'
type Offer = {price: string; grosz: number}
type Sandbox = {
  organization: string
  reference: string
  apiKey: string
  webhookSecret: string
  origin: string
  offers: Partial<Record<Plan,Offer>>
  binding?: {customer:string; plan:Plan; session?:string; onSession:(id:string)=>Promise<void>}
}
type Actor = {id:number; organizationId:string; sessionVersion:number}
const version = '2025-03-31.basil'

function check(value: unknown): asserts value {
  if (!value) throw new Error('STRIPE_TEST_REFUSED')
}

// No live keys or user-supplied return URLs. Construct only in an isolated test process.
export function stripeSandbox(db: Database, config: Sandbox, transport: typeof fetch) {
  check(/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(config.apiKey) && /^whsec_[A-Za-z0-9]{16,}$/.test(config.webhookSecret))
  check(/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(config.origin))
  check(config.organization && /^[a-f0-9]{32}$/.test(config.reference))
  const offers = Object.values(config.offers)
  const bound=config.binding
  if(bound) check(/^cus_[a-zA-Z0-9]+$/.test(bound.customer) && Boolean(config.offers[bound.plan]))
  check(offers.every(o=>/^price_[A-Za-z0-9]+$/.test(o.price) && Number.isSafeInteger(o.grosz) && o.grosz>0))
  check(offers.length>0 && new Set(offers.map(o=>o.price)).size===offers.length)

  async function request(path:string, body?:URLSearchParams) {
    const headers:Record<string,string> = {Authorization:'Bearer '+config.apiKey,'Stripe-Version':version}
    if (body) headers['Idempotency-Key'] = createHash('sha256').update('checkout-v1:'+config.reference).digest('hex')
    const response = await transport('https://api.stripe.com/v1/'+path,{
      method:body?'POST':'GET',headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
    })
    check(response.ok)
    return response.json()
  }

  async function stripe(path:string, body?:URLSearchParams) {
    const result = await request(path,body)
    check(result.livemode===false)
    return result
  }

  async function checkout(actor:Actor, plan:Plan) {
    check(actor.organizationId===config.organization && (plan==='starter'||plan==='pro'))
    const offer=config.offers[plan]
    check(offer && (!bound || bound.plan===plan))
    const user = await db.user.findFirst({where:{id:actor.id,organizationId:config.organization},
      select:{role:true,restrictedAccess:true,sessionVersion:true,organization:{select:{status:true,plan:true,billingProvider:true,billingCustomerId:true,billingSubscriptionId:true,currentPeriodEndsAt:true}}}})
    check(user && user.role==='admin' && !user.restrictedAccess && user.sessionVersion===actor.sessionVersion)
    const org=user.organization
    check(org && org.status==='active' && org.plan==='free' && org.billingProvider==='manual' && !org.billingCustomerId && !org.billingSubscriptionId && !org.currentPeriodEndsAt)
    if(bound){
      // Check the sandbox before creating Checkout. Stripe list envelopes have no livemode.
      const [price,customer,history]=await Promise.all([
        stripe('prices/'+offer.price),
        stripe('customers/'+bound.customer),
        request('subscriptions?customer='+bound.customer+'&status=all&limit=1')
      ])
      check(price.object==='price' && price.id===offer.price && price.active===true &&
        price.type==='recurring' && price.billing_scheme==='per_unit' && !price.transform_quantity &&
        price.currency==='pln' && price.unit_amount===offer.grosz &&
        price.recurring?.interval==='month' && price.recurring.interval_count===1 &&
        price.recurring.usage_type==='licensed')
      check(customer.object==='customer' && customer.id===bound.customer && !customer.deleted &&
        customer.balance===0 && (customer.email===null ||
          (typeof customer.email==='string' && /^[a-z0-9._+-]+@example\.test$/i.test(customer.email))))
      check(history.object==='list' && history.url==='/v1/subscriptions' &&
        Array.isArray(history.data) && history.data.length===0 && history.has_more===false)
    }
    const back = config.origin+'/settings/billing'
    const form = new URLSearchParams({
      mode:'subscription',client_reference_id:config.reference,
      ...(bound?{customer:bound.customer}:{}),
      'line_items[0][price]':offer.price,'line_items[0][quantity]':'1',
      'subscription_data[metadata][order]':config.reference,
      'subscription_data[metadata][plan]':plan,
      success_url:back+'?checkout=returned',cancel_url:back+'?checkout=cancelled'
    })
    const session=await stripe('checkout/sessions',form)
    const url=new URL(session.url)
    check(session.mode==='subscription' && session.client_reference_id===config.reference &&
      session.status==='open' && /^cs_test_[a-zA-Z0-9]+$/.test(session.id) &&
      url.origin==='https://checkout.stripe.com' && !url.username && !url.password)
    if(bound){
      check(session.object==='checkout.session' && session.currency==='pln' &&
        session.amount_total===offer.grosz && session.customer===bound.customer && (!bound.session || bound.session===session.id))
      await bound.onSession(session.id)
    }
    return url.href
  }

  // The raw bytes, never reserialized JSON. The event is only a trigger.
  async function notify(raw:Buffer,signature:string) {
    check(raw.length>0 && raw.length<=262144 && signature.length<4096)
    const parts=signature.split(',').map(p=>p.trim())
    const timestamps=parts.filter(p=>p.startsWith('t='))
    check(timestamps.length===1 && /^t=\d{10}$/.test(timestamps[0]))
    const timestamp=Number(timestamps[0].slice(2))
    check(Math.abs(Math.floor(Date.now()/1000)-timestamp)<=300)
    const mac=createHmac('sha256',config.webhookSecret).update(timestamp+'.').update(raw).digest()
    check(parts.some(p=>/^v1=[a-f0-9]{64}$/.test(p)&&timingSafeEqual(mac,Buffer.from(p.slice(3),'hex'))))
    const event=JSON.parse(raw.toString('utf8'))
    check(event.object==='event' && event.livemode===false && !event.account && (event.api_version===version ||
      (bound && event.api_version==='2026-10-28.endive')))
    if (!['checkout.session.completed','checkout.session.async_payment_succeeded','invoice.paid'].includes(event.type)) return 'ignored'
    const obj=event.data.object
    const invoiceEvent=event.type==='invoice.paid'
    if(invoiceEvent) check(obj.object==='invoice' && typeof obj.id==='string' && obj.status==='paid')
    else check(obj.object==='checkout.session' && /^cs_test_[a-zA-Z0-9]+$/.test(obj.id) && obj.mode==='subscription' && obj.client_reference_id===config.reference)
    if(!invoiceEvent && obj.payment_status!=='paid') return 'pending'
    const id=invoiceEvent ? obj.parent?.subscription_details?.subscription : obj.subscription
    check(typeof id==='string' && /^sub_[A-Za-z0-9]+$/.test(id))
    if(bound){
      if(invoiceEvent) check(obj.parent?.type==='subscription_details')
      check(bound.session && obj.customer===bound.customer)
      if(!invoiceEvent) check(obj.id===bound.session)
      const session=await stripe('checkout/sessions/'+bound.session)
      check(session.id===bound.session && session.object==='checkout.session' && session.status==='complete' &&
        session.client_reference_id===config.reference && session.mode==='subscription' &&
        session.subscription===id && session.customer===bound.customer && session.payment_status==='paid' &&
        session.currency==='pln' && session.amount_total===config.offers[bound.plan]?.grosz)
    }
    const sub=await stripe('subscriptions/'+id+'?expand%5B%5D=latest_invoice')
    check(sub.id===id && sub.object==='subscription' && sub.status==='active' &&
      sub.metadata?.order===config.reference && sub.customer===obj.customer && /^cus_[a-zA-Z0-9]+$/.test(sub.customer))
    const plan=sub.metadata.plan
    check(plan==='starter'||plan==='pro')
    const offer=config.offers[plan as Plan]
    check(offer && (!bound || plan===bound.plan))
    const item=sub.items.data[0], invoice=sub.latest_invoice
    check(sub.items.data.length===1 && sub.items.has_more===false && item.quantity===1 &&
      item.price.id===offer.price && item.price.currency==='pln' && item.price.unit_amount===offer.grosz &&
      item.price.recurring.interval==='month' && item.price.recurring.interval_count===1)
    check(invoice.object==='invoice' && /^in_[A-Za-z0-9]+$/.test(invoice.id) && invoice.livemode===false && invoice.status==='paid' &&
      invoice.customer===sub.customer && invoice.currency==='pln' && invoice.amount_paid===offer.grosz &&
      invoice.parent?.subscription_details?.subscription===id && invoice.amount_remaining===0)
    if(bound) check(invoice.parent.type==='subscription_details' && invoice.collection_method==='charge_automatically' && invoice.amount_due===offer.grosz && !sub.pause_collection)
    if(invoiceEvent && obj.id!==invoice.id) return 'superseded'
    if(!invoiceEvent && obj.invoice!==invoice.id) return 'superseded'
    if(!invoiceEvent) check(obj.invoice===invoice.id && obj.amount_total===offer.grosz && obj.currency==='pln')
    check(Number.isSafeInteger(item.current_period_end) && item.current_period_end>Date.now()/1000)
    const end=new Date(item.current_period_end*1000)
    // Atomic first activation or monotonic extension. Never reassign a different subscription.
    const result=await db.organization.updateMany({
      where:{id:config.organization,status:'active',OR:[
        {plan:'free',billingProvider:'manual',billingCustomerId:null,billingSubscriptionId:null,currentPeriodEndsAt:null},
        {plan,billingProvider:'stripe',billingCustomerId:sub.customer,billingSubscriptionId:id,
          billingPriceId:offer.price,currentPeriodEndsAt:{lt:end}}
      ]},
      data:{plan,billingProvider:'stripe',billingStatus:'active',billingCustomerId:sub.customer,
        billingSubscriptionId:id,billingPriceId:offer.price,currentPeriodEndsAt:end,cancelAtPeriodEnd:sub.cancel_at_period_end===true}
    })
    if(result.count===1) return 'applied'
    const existing=await db.organization.findFirst({where:{id:config.organization,plan,billingProvider:'stripe',
      billingCustomerId:sub.customer,billingSubscriptionId:id,billingPriceId:offer.price,currentPeriodEndsAt:{gte:end}},select:{id:true}})
    check(existing)
    return 'duplicate'
  }
  return {checkout,notify}
}
