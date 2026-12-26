import {serveEdge} from './serve.js'
import {productionPool,store} from './store.js'
import {transport} from './service.js'
declare const EdgeRuntime: {waitUntil(task: Promise<unknown>): void}
const names=['SB_REF','SB_HOST','SB_PASSWORD','SANDBOX_ACCOUNT','SANDBOX_READER',
  'SANDBOX_SIGNING_SECRET','CRON_SECRET','SANDBOX_ENABLED','SUPABASE_URL']
const env=Object.fromEntries(names.map(k=>[k,Deno.env.get(k)]))
let app: ((request:Request)=>Promise<Response>) | undefined
Deno.serve(async(request:Request)=>{
  if(env.SANDBOX_ENABLED!=='1'||!env.SB_REF||env.SUPABASE_URL!=='https://'+env.SB_REF+'.supabase.co'){
    return new Response(null,{status:404})
  }
  try{
    if(!app){
      const read=transport(env.SANDBOX_READER)
      app=serveEdge(env,store(productionPool(env)),read,(job:Promise<unknown>)=>EdgeRuntime.waitUntil(job))
    }
    return await app!(request)
  }catch{return new Response(null,{status:503})}
})
