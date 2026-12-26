import {mock} from './provider.js'
import {serveEdge} from './serve.js'
import {productionPool,store} from './store.js'
declare const EdgeRuntime: {waitUntil(task: Promise<unknown>): void}
const env={
  SB_REF:Deno.env.get('SB_REF'),SB_HOST:Deno.env.get('SB_HOST'),SB_PASSWORD:Deno.env.get('LAB_PASSWORD'),
  SANDBOX_ACCOUNT:'acct_A',SANDBOX_SIGNING_SECRET:Deno.env.get('LAB_SIGN'),CRON_SECRET:Deno.env.get('LAB_TICK')
}
const enabled=env.SB_PASSWORD&&env.SB_REF&&Deno.env.get('SUPABASE_URL')==='https://'+env.SB_REF+'.supabase.co'
const db=enabled?store(productionPool(env)):null
Deno.serve(async(request:Request)=>{
  if(!db)return new Response(null,{status:404})
  try{
    const [state]=await db.$queryRaw`SELECT i,start,offline,canceled FROM stripe_lab.provider`
    return await serveEdge(env,db,mock(state),(task:Promise<unknown>)=>EdgeRuntime.waitUntil(task))(request)
  }catch{return new Response(null,{status:503})}
})
