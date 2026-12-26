import {waitUntil} from '@vercel/functions'
import {store,productionPool} from './store.js'
import {service,transport} from './service.js'
let app
export async function handle(request,method){
  const env=process.env
  if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||env.SANDBOX_ENABLED!=='1'
     ||env.DATABASE_URL||env.STRIPE_SECRET_KEY||env.SUPABASE_SERVICE_ROLE_KEY)return new Response(null,{status:404})
  try{
    if(!app){
      const read=transport(env.SANDBOX_READER)
      app=service({db:store(productionPool(env)),read,expected:env.SANDBOX_ACCOUNT,
        secret:env.SANDBOX_SIGNING_SECRET,cron:env.CRON_SECRET,wait:waitUntil})
    }
    return await app[method](request)
  }catch{return new Response(null,{status:503})}
}
