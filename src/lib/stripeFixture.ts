import { prisma } from './prisma'
import { stripeSandbox } from './stripeSandbox'
import { isConferenceDemoSession } from './conferenceDemo'

export const testOrigin='http://127.0.0.1:3119'

export function automaticFixture(){
  if(process.env.VERCEL || process.env.STRIPE_FIXTURE_MODE!=='isolated-local') return null
  const { STRIPE_FIXTURE_ORG:organization, STRIPE_FIXTURE_ORDER:reference,
    STRIPE_FIXTURE_PRICE:price, STRIPE_FIXTURE_CUSTOMER:customer,
    STRIPE_FIXTURE_SECRET:webhookSecret, STRIPE_FIXTURE_GATEWAY:gateway }=process.env
  if(!organization || !reference || !/^[a-f0-9]{32}$/.test(reference) ||
    !price || !/^price_[a-zA-Z0-9]+$/.test(price) || !customer || !/^cus_[a-zA-Z0-9]+$/.test(customer) ||
    !webhookSecret || !/^whsec_[a-zA-Z0-9]{16,}$/.test(webhookSecret)) return null
  const url=new URL(process.env.DATABASE_URL || 'about:blank')
  if(url.hostname!=='127.0.0.1' || url.protocol!=='postgresql:' || !url.port || url.port==='5432' ||
    url.pathname!=='/lead_assignment_qa' || url.search || url.hash) return null
  const simulated=gateway==='loopback'
  const apiKey=simulated?'sk_test_LocalOnly':process.env.STRIPE_FIXTURE_API_KEY
  if(!apiKey || !/^(?:sk|rk)_test_[A-Za-z0-9]+$/.test(apiKey) || (!simulated && gateway!=='stripe-test')) return null
  return {organization,reference,customer,price,webhookSecret,apiKey,simulated}
}

type Fixture=NonNullable<ReturnType<typeof automaticFixture>>
type Order={actor:number;session_version:number;session:string|null;fresh:boolean}

async function order(c:Fixture) {
  const [record]=await prisma.$queryRaw<Order[]>`
    SELECT o.actor,o.session_version,o.session,o.created_at>now()-interval '12 hours' AS fresh
    FROM stripe_test_orders o JOIN "Organization" g ON g.id=o.organization
    WHERE o.organization=${c.organization} AND o.reference=${c.reference}
    AND o.customer=${c.customer} AND o.price=${c.price} AND g.slug LIKE 'framework-%'`
  return record
}

function client(c:Fixture,record:Order) {
  // The fake listener receives no credentials and lives at one fixed loopback address.
  const transport:typeof fetch=async (target,init)=>{
    if(!c.simulated)return fetch(target,init)
    const endpoint=new URL(String(target))
    if(endpoint.origin!=='https://api.stripe.com')throw Error('BAD_TARGET')
    const headers=new Headers(init?.headers)
    headers.delete('Authorization')
    return fetch('http://127.0.0.1:3121'+endpoint.pathname+endpoint.search,{...init,headers})
  }
  return stripeSandbox(prisma,{
    ...c,origin:testOrigin,offers:{starter:{price:c.price,grosz:1000}},
    binding:{customer:c.customer,plan:'starter',session:record.session??undefined,
      async onSession(id){
        const changed=await prisma.$executeRaw`
          UPDATE stripe_test_orders SET session=${id}
          WHERE organization=${c.organization} AND reference=${c.reference}
          AND actor=${record.actor} AND session_version=${record.session_version}
          AND customer=${c.customer} AND price=${c.price} AND (session IS NULL OR session=${id})`
        if(changed!==1)throw Error('UNBOUND_ORDER')
      }}
  },transport)
}

export async function begin(c:Fixture,user:Record<string,unknown>) {
  if(isConferenceDemoSession(user) || user.organizationId!==c.organization || user.role!=='admin')return null
  const id=Number(user.id), sessionVersion=Number(user.sessionVersion)
  const permitted=await prisma.user.findFirst({where:{id,organizationId:c.organization,sessionVersion,
    restrictedAccess:false,role:'admin',organization:{status:'active',plan:'free',slug:{startsWith:'framework-'},
      billingCustomerId:null,billingSubscriptionId:null,billingProvider:'manual',currentPeriodEndsAt:null}},select:{id:true}})
  if(!permitted)return null
  await prisma.$executeRaw`INSERT INTO stripe_test_orders(organization,actor,session_version,reference,customer,price)
    VALUES (${c.organization},${id},${sessionVersion},${c.reference},${c.customer},${c.price}) ON CONFLICT DO NOTHING`
  const record=await order(c)
  if(!record?.fresh || record.actor!==id || record.session_version!==sessionVersion)return null
  return client(c,record).checkout({id,organizationId:c.organization,sessionVersion},'starter')
}

export async function fulfill(c:Fixture,body:Buffer,signature:string){
  const record=await order(c)
  if(!record?.session || !/^cs_test_[a-zA-Z0-9]+$/.test(record.session))throw Error('NO_ORDER')
  return client(c,record).notify(body,signature)
}
