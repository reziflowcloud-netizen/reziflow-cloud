import pg from 'pg'
import {createServer} from 'node:http'
import {service,transport} from '../bundle/lib/service.js'
import {store} from '../bundle/lib/store.js'
import {mock} from './provider.mjs'
const state=JSON.parse(process.env.FIXTURE)
const pool=new pg.Pool({host:'127.0.0.1',port:55496,database:'sandbox_qa',user:'lh_sandbox_worker',
  password:process.env.WORKER_PASSWORD,max:4})
const provider=mock(state)
const read=transport('rk_test_'+'T'.repeat(30),async(url,opt)=>{
  if(opt.method!=='GET'||opt.redirect!=='error'||!url.startsWith('https://api.stripe.com/v1/'))throw Error()
  return Response.json(await provider(url.slice('https://api.stripe.com/v1/'.length)))
})
const inflight=new Set()
const app=service({db:store(pool),read,expected:'acct_A',secret:process.env.SECRET,cron:process.env.CRON,
  wait:job=>{inflight.add(job);job.finally(()=>inflight.delete(job))}})
const server=createServer(async(req,res)=>{
  const post=req.method==='POST'
  const response=await app[post?'webhook':'tick'](new Request('http://127.0.0.1'+req.url,{
    method:req.method,headers:req.headers,...(post?{body:req,duplex:'half'}:{})}))
  res.writeHead(response.status);res.end()
})
// Simulate Vercel Cron via its authenticated HTTP entry point, independently of deliveries.
let busy=false
const schedule=setInterval(async()=>{
  if(!state.cron||busy)return
  busy=true
  try{await fetch('http://127.0.0.1:'+server.address().port+'/api/reconcile',{
    headers:{authorization:'Bearer '+process.env.CRON},signal:AbortSignal.timeout(8000)})}
  catch{if(process.connected)process.exitCode=1}finally{busy=false}
},180)
process.on('message',async next=>{
  const cron=state.cron
  state.cron=false
  while(busy)await new Promise(resolve=>setTimeout(resolve,10))
  Object.assign(state,{cron},next)
  process.send('ok')
})
process.on('disconnect',()=>{
  clearInterval(schedule)
  server.close(async()=>{await Promise.all(inflight);await pool.end()})
})
server.listen(0,'127.0.0.1',()=>process.send(server.address().port))
