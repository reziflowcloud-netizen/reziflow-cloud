import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import {Invalid,verify,project,processEvent,resolve} from './core.js'
const reply=status=>new Response(null,{status,headers:{'cache-control':'private, no-store'}})
function same(left,right){
  return typeof left==='string' && Buffer.byteLength(left)===Buffer.byteLength(right)
    && timingSafeEqual(Buffer.from(left),Buffer.from(right))
}
function authorizedSync(header,secret){
  if(same(header,'Bearer '+secret))return true // manual HTTPS verification only
  const match=/^Bearer v1\.(\d{10})\.([0-9a-f]{64})$/.exec(header||'')
  if(!match||Math.abs(Number(match[1])-Math.floor(Date.now()/1000))>60)return false
  return same(match[2],createHmac('sha256',secret).update('GET /sync '+match[1]).digest('hex'))
}
export function transport(key,http=fetch){
  if(!/^rk_test_[A-Za-z0-9]{24,}$/.test(key||''))throw Error('sandbox reader required')
  return async path=>{
    if(!/^(subscriptions\/sub_\w+\?expand\[\]=latest_invoice|payment_intents\/pi_\w+\?expand\[\]=latest_charge|charges\/ch_\w+|invoices\/in_\w+|invoice_payments\?(invoice=in_\w+&status=paid|status=paid&payment\[type\]=payment_intent&payment\[payment_intent\]=pi_\w+))$/.test(path))throw Error('read refused')
    const response=await http('https://api.stripe.com/v1/'+path,{method:'GET',redirect:'error',
      headers:{authorization:'Bearer '+key,'Stripe-Version':'2026-12-16.endive'},
      cache:'no-store',signal:AbortSignal.timeout(3500)})
    if(!response.ok)throw Error('reader unavailable')
    return response.json()
  }
}
// Restricted keys do not expose /v1/account. The pinned account, test signing
// secret and GET of its exact globally unique subscription scope this worker.
export async function account(read,expected,b){
  if(!b||b.account!==expected||!/^sub_[A-Za-z0-9]+$/.test(b.subscription))throw Error('sandbox mismatch')
  const s=await read('subscriptions/'+b.subscription+'?expand[]=latest_invoice')
  const invoice=s.latest_invoice
  if(s.object!=='subscription'||s.livemode!==false||s.id!==b.subscription||s.customer!==b.customer||
    s.items?.data?.length!==1||s.items.data[0].price?.id!==b.price||
    invoice?.object!=='invoice'||invoice.livemode!==false||invoice.customer!==b.customer||
    invoice.parent?.subscription_details?.subscription!==b.subscription)throw new Invalid()
}
async function binding(db,expected){
  const [b]=await db.$queryRaw`SELECT b.* FROM stripe_qa.binding b
    JOIN pg_roles r ON r.rolname=current_user
    WHERE current_user='lh_sandbox_worker' AND session_user=current_user
      AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls)
      AND b.organization='stripe-fixture-single' AND b.account=${expected} AND NOT b.paused`
  if(!b)throw Error('inactive')
  return b
}
async function raw(req){
  if (!req.body)throw new Invalid()
  const reader=req.body.getReader(), chunks=[]
  let bytes=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    bytes+=value.length
    if(bytes>262144){await reader.cancel();throw new Invalid()}
    chunks.push(Buffer.from(value))
  }
  return Buffer.concat(chunks)
}
function matches(b,event){
  const d=event.data
  if(event.kind==='invoice')return d.customer===b.customer && d.parent.subscription_details.subscription===b.subscription
  if(event.kind==='subscription')return d.customer===b.customer && d.id===b.subscription
  if(event.kind==='charge')return d.customer===b.customer
  // Disputes and fraud warnings only carry the charge. Resolve in the worker.
  return true
}
async function enqueue(db,b,event){
  const json=JSON.stringify(event)
  await db.$executeRaw`INSERT INTO stripe_qa.inbox(id,trigger_data)
    SELECT ${event.key},${json}::jsonb FROM stripe_qa.binding
    WHERE organization=${b.organization} AND NOT paused ON CONFLICT(id) DO NOTHING`
  const [row]=await db.$queryRaw`SELECT status FROM stripe_qa.inbox
    WHERE id=${event.key} AND trigger_data=${json}::jsonb`
  if(!row||row.status==='rejected')throw new Invalid()
  return row.status==='pending'
}
async function drain(db,read,expected,periodic){
  const b=await binding(db,expected)
  const deadline=Date.now()+29000
  try{await account(read,expected,b)}catch(error){
    if(error instanceof Invalid)await db.$executeRaw`UPDATE stripe_qa.health SET needs_review=true WHERE singleton`
    throw error
  }
  const rows=await db.$queryRaw`SELECT id,trigger_data FROM stripe_qa.inbox
    WHERE status='pending' AND next_attempt<=now() ORDER BY next_attempt,id LIMIT 8`
  for(const row of rows){
    if(Date.now()>deadline)break
    try{
      const event=project(row.trigger_data)
      if(row.id!==event.key||!matches(b,event))throw new Invalid()
      if(!['invoice','subscription'].includes(event.kind)){
        const source=await resolve(event,read)
        if(source.customer!==b.customer||source.sub!==b.subscription){
          await db.$executeRaw`UPDATE stripe_qa.inbox SET status='rejected' WHERE id=${row.id} AND status='pending'`
          continue
        }
      }
      await processEvent(db,read,event)
      await db.$executeRaw`UPDATE stripe_qa.inbox SET status='done' WHERE id=${row.id} AND status='pending'`
    }catch(error){
      await db.$executeRaw`UPDATE stripe_qa.inbox SET attempts=attempts+1,
        status=CASE WHEN ${error instanceof Invalid} OR attempts>=11 THEN 'review' ELSE 'pending' END,
        next_attempt=now()+interval '30 seconds' WHERE id=${row.id} AND status='pending'`
    }
  }
  if(!periodic)return
  const fresh=await binding(db,expected)
  const key='sync_'+createHash('sha256').update(JSON.stringify([fresh.organization,fresh.subscription,fresh.revision])).digest('hex')
  try{
    await processEvent(db,read,{kind:'subscription',type:'reconcile',key,
      data:{id:fresh.subscription,customer:fresh.customer}},fresh)
    await db.$executeRaw`UPDATE stripe_qa.health SET last_success=now() WHERE singleton`
  }catch(error){
    if(error instanceof Invalid)await db.$executeRaw`UPDATE stripe_qa.health SET needs_review=true WHERE singleton`
    throw error
  }
}
export function service({db,read,expected,secret,cron,wait}){
  if(!/^acct_[a-zA-Z0-9]+$/.test(expected||'')||!/^whsec_[A-Za-z0-9]{32,}$/.test(secret||'')
      || !/^[A-Za-z0-9_-]{32,}$/.test(cron||''))throw Error('configuration')
  return {
    async webhook(req){
      if(req.method!=='POST')return reply(404)
      try{
        const body=await raw(req)
        const event=verify(body,req.headers.get('stripe-signature')||'',secret)
        if(!event)return reply(204)
        const created=JSON.parse(body.toString('utf8')).created
        const b=await binding(db,expected)
        const minimal=project(event)
        if(!Number.isSafeInteger(created)||created<Math.floor(b.since.getTime()/1000)||
          created>Math.floor(Date.now()/1000)+300 || !matches(b,minimal))return reply(400)
        if(await enqueue(db,b,minimal)){
          wait(drain(db,read,expected,false).catch(()=>console.warn('sandbox_retry_pending')))
        }
        return reply(204)
      }catch(error){return reply(error instanceof Invalid?400:503)}
    },
    async tick(req){
      if(req.method!=='GET'||!authorizedSync(req.headers.get('authorization'),cron))return reply(404)
      try{await drain(db,read,expected,true);return reply(204)}catch{return reply(503)}
    }
  }
}
