import {service} from './service.js'
import {assertBillingLimit,isBillingLimitError,getPlanDefinition} from './billing.js'

export function serveEdge(env,db,read,wait){
  const app=service({db,read,wait,expected:env.SANDBOX_ACCOUNT,secret:env.SANDBOX_SIGNING_SECRET,cron:env.CRON_SECRET})
  return async request=>{
    const route=new URL(request.url).pathname.replace(/^\/legalhub-sandbox\//,'/')
    if(route==='/stripe')return app.webhook(request)
    if(route!=='/sync')return new Response(null,{status:404})
    const response=await app.tick(request)
    if(response.status!==204)return response
    const [row]=await db.$queryRaw`SELECT * FROM stripe_crm.access_check WHERE id='stripe-fixture-single'`
    const crm={organization:{findUnique:async()=>row},client:{count:async()=>row.clients}}
    let canAddClient=true
    try{await assertBillingLimit(row.id,'clients',1,crm)}catch(error){
      if(!isBillingLimitError(error))throw error
      canAddClient=false
    }
    return Response.json({plan:row.plan,status:row.billingStatus,limit:getPlanDefinition(row.plan).limits.clients,
      canAddClient},{headers:{'cache-control':'private, no-store'}})
  }
}
