// Local fixture owner only. Pause this binding and restore the last applied revision.
// No deletion of history, no provider mutation, and no automatic restart.
export async function rollbackFixture(db,org,key) {
  const expect=value=>{if(!value)throw Error('ROLLBACK_REFUSED')}
  expect(org.startsWith('stripe-fixture-'))
  await db.$transaction(async tx=>{
    const [target]=await tx.$queryRaw`SELECT current_database()='legalhub_webhook_qa' AND current_user='synthetic'
      AND session_user=current_user AS ok`
    expect(target?.ok)
    const [r]=await tx.$queryRaw`SELECT r.applied,r.previous,r.subscription,r.revision,b.customer,b.price,b.plan
      FROM stripe_qa.receipt r JOIN stripe_qa.binding b ON b.organization=r.organization
      AND b.subscription=r.subscription AND b.revision=r.revision
      WHERE r.id=${key} AND r.organization=${org} AND NOT b.paused FOR UPDATE OF b`
    expect(r)
    const {applied:a,previous:p}=r
    expect(await tx.$executeRaw`UPDATE stripe_qa.binding SET paused=true,revision=revision+1,invoice=${p.invoice},
      refunded=${p.refund},review=review OR ${p.review}
      WHERE organization=${org} AND subscription=${r.subscription} AND revision=${r.revision}
        AND invoice IS NOT DISTINCT FROM ${a.invoice} AND refunded=${a.refund} AND review=${a.review}`===1)
    expect(await tx.$executeRaw`UPDATE public."Organization" SET "billingStatus"=${p.status},
      "currentPeriodEndsAt"=(${p.period}::timestamptz AT TIME ZONE 'UTC'),"cancelAtPeriodEnd"=${p.cancel}
      WHERE id=${org} AND status='active' AND "billingProvider"='stripe' AND "billingPriceId"=${r.price}
      AND plan=${r.plan} AND "billingCustomerId"=${r.customer} AND "billingSubscriptionId"=${r.subscription}
      AND "billingStatus"=${a.status} AND "currentPeriodEndsAt"=(${a.period}::timestamptz AT TIME ZONE 'UTC')
      AND "cancelAtPeriodEnd"=${a.cancel}`===1)
    await tx.$executeRaw`INSERT INTO stripe_qa.rollback_log(event) VALUES (${key})`
  })
}
