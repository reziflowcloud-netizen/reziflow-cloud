import { automaticFixture } from './stripeFixture'
import { prisma } from './prisma'
import { isConferenceDemoSession } from './conferenceDemo'

// QA navigation only. No entitlement or payment-state mutation on either side of the redirect.
export async function sandboxCheckout(user: Record<string,unknown>) {
  if (process.env.VERCEL || process.env.STRIPE_FIXTURE_MODE !== 'isolated-local') return null
  const { STRIPE_FIXTURE_ORG: org, STRIPE_FIXTURE_ORDER: order, STRIPE_FIXTURE_LINK: link } = process.env
  if (!org || org !== user.organizationId || isConferenceDemoSession(user) || user.role !== 'admin') return null
  const automatic=automaticFixture()
  if(process.env.STRIPE_FIXTURE_GATEWAY && !automatic) return null
  if (!order || !/^[a-f0-9]{32}$/.test(order)) return null
  if(!automatic && (!link || !/^https:\/\/buy\.stripe\.com\/test_[A-Za-z0-9]+$/.test(link))) return null
  const db = new URL(process.env.DATABASE_URL || 'about:blank')
  if (db.protocol !== 'postgresql:' || db.hostname !== '127.0.0.1' || !db.port || db.port==='5432' ||
      db.pathname !== '/lead_assignment_qa' || db.search || db.hash) return null
  const permitted = await prisma.user.findFirst({
    where: { id:Number(user.id), organizationId:org, sessionVersion:Number(user.sessionVersion), role:'admin',
      restrictedAccess:false, organization:{status:'active',plan:'free',slug:{startsWith:'framework-'},
        billingProvider:'manual',billingCustomerId:null,billingSubscriptionId:null} },
    select:{id:true}
  })
  if (!permitted) return null
  if(automatic) return 'automatic'
  if(!link)return null
  const destination = new URL(link)
  destination.searchParams.set('client_reference_id', order)
  return destination.href
}
