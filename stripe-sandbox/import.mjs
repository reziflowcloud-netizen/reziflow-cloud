// Operator-only, deliberately absent from the Vercel artifact.
import assert from 'node:assert/strict'
import {reconcile} from './bundle/lib/core.js'
import {account} from './bundle/lib/service.js'

// Supply just the confirmed projection through an in-memory operator adapter.
// No organization ID, CRM login, Checkout, personal data or provider payload.
export async function register(db,read,expected,b){
  assert.deepEqual(Object.keys(b).sort(),['account','cancel','customer','invoice','period','price','subscription'])
  assert.match(b.account,/^acct_[a-zA-Z0-9]+$/)
  assert.equal(b.account,expected)
  assert.match(b.subscription,/^sub_[a-zA-Z0-9]+$/)
  assert.match(b.customer,/^cus_[a-zA-Z0-9]+$/)
  assert.match(b.price,/^price_[a-zA-Z0-9]+$/)
  assert.match(b.invoice,/^in_[a-zA-Z0-9]+$/)
  assert.equal(typeof b.cancel,'boolean')
  assert.ok(Number.isSafeInteger(b.period))
  await account(read,expected,b)
  const period=new Date(1000*b.period)
  const state=await reconcile({...b,amount:1000,currency:'pln',period,refunded:0},read,Math.floor(Date.now()/1000))
  assert.ok(state.invoice===b.invoice&&state.period.getTime()===period.getTime()&&
    state.status==='active'&&state.refund===0&&state.cancel===b.cancel)
  await db.$transaction(async tx=>{
    await tx.$executeRaw`INSERT INTO stripe_qa.binding
      (organization,account,customer,subscription,price,plan,amount,currency,invoice)
      VALUES ('stripe-fixture-single',${expected},${b.customer},${b.subscription},${b.price},'starter',1000,'pln',${b.invoice})`
    await tx.$executeRaw`INSERT INTO stripe_qa.contract
      (id,"billingCustomerId","billingSubscriptionId","billingProvider","billingPriceId",
       "billingStatus","currentPeriodEndsAt","cancelAtPeriodEnd",plan,status)
      VALUES ('stripe-fixture-single',${b.customer},${b.subscription},'stripe',${b.price},'active',
        (${period}::timestamptz AT TIME ZONE 'UTC'),${b.cancel},'starter','active')`
  })
}
