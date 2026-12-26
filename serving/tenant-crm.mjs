import {createPublicKey,createHmac} from 'node:crypto'
import {verifyToken} from '../src/lib/authToken.ts'
import {isMcpDemo} from '../src/lib/mcp/demoPolicy.ts'
import {createReader} from '../current/reader.mjs'
import {analyticsPeriod} from '../src/lib/analytics/policy.ts'
import {metricBundle} from '../src/lib/analytics/bundle.ts'
import {deny,digest} from './protocol.mjs'
import {credentials,exchange,issuer,route,identity,uid,client,clients,management,decision,unpack,reply} from './tenant-protocol.mjs'

const html=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
function config(){
  if(process.env.MCP_BRIDGE_ENABLED!=='true')deny()
  const {config:c,signing,tenantAccess}=JSON.parse(process.env.BRIDGE_CONFIG)
  const keys=credentials(c,signing,tenantAccess)
  const send=data=>exchange(keys,issuer(c)+'/tenant-controls',management.parse(data))
  return {c,keys,send}
}
export async function tenantAdmission(p,enabled){
  const {keys,send}=config()
  return await send({action:'admission',pin:keys.signPin(p),enabled})
}
export async function tenantAdmitted(organizationId){
  return config().send({action:'status',organizationId})
}
export async function tenantEligible(p){
  const {id,organizationId}=identity.parse(p)
  const admitted=await tenantAdmitted(organizationId)
  return admitted?.organizationId===organizationId && admitted.id===id
}
function exclude(c,p){
  if(isMcpDemo(p)||p.id===c.pin.id||p.organizationId===c.pin.organizationId||
    p.organizationId===process.env.CONFERENCE_DEMO_ORGANIZATION_ID||
    process.env.SHARED_DEMO_BINDING?.startsWith(p.organizationId+':'))deny()
}
async function live(db,c,p){
  exclude(c,p)
  const row=await db.user.findFirst({where:{id:p.id,organizationId:p.organizationId,role:'admin',sessionVersion:p.sessionVersion,
    restrictedAccess:false,organization:{status:'active',slug:{not:'legalhub-public-demo-v1'}}},
    select:{organization:{select:{name:true}}}})
  if(!row?.organization)deny()
  return row.organization.name
}
async function crmSession(request,db,c){
  const headers=request.headers
  if(headers.get('host')!==new URL(c.crmOrigin).host||request.method==='POST'&&headers.get('origin')!==c.crmOrigin)deny()
  const tokens=(headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('auth-token='))
  const raw=tokens.length===1&&tokens[0].slice(11)
  const p=raw&&await verifyToken(raw)
  if(!p||p.role!=='admin'||p.restrictedAccess===true||!Number.isSafeInteger(p.sessionVersion))deny()
  const name=await live(db,c,p)
  return {actor:{id:p.id,organizationId:p.organizationId,sessionVersion:p.sessionVersion},name,token:digest(raw)}
}
const headers={'cache-control':'no-store','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"}
function refused(){return new Response(null,{status:403,headers})}
async function body(req){
  const chunks=[]
  let size=0
  for await(const part of req.body){if((size+=part.byteLength)>4096)deny();chunks.push(part)}
  return Buffer.concat(chunks).toString('utf8')
}
export async function tenantManagement(req,db){
  try{
    const {c,send}=config(),{token,actor}=await crmSession(req,db,c)
    if(!['GET','POST'].includes(req.method))deny()
    const form=req.method==='POST'?new URLSearchParams(await body(req)):null
    if(form&&form.size!==3)deny()
    const change=form?Object.fromEntries(form):null
    const result=await send({action:'controls',actor,token,change})
    return form?new Response(null,{status:204,headers}):Response.json(result,{headers})
  }catch{return refused()}
}
export async function tenantConsent(req,db){
  try{
    const {c,send}=config(),url=new URL(req.url)
    const id=uid.parse(url.searchParams.get('uid')),who=client.parse(url.searchParams.get('client'))
    if(url.searchParams.size!==2||req.headers.get('host')!==new URL(c.crmOrigin).host)deny()
    const render=text=>new Response('<!doctype html><meta charset="utf-8">'+text,{headers:{...headers,'content-type':'text/html; charset=utf-8',
      'content-security-policy':headers['content-security-policy'].replace("form-action 'self'","form-action 'self' "+new URL(c.issuer).origin)}})
    if(req.method==='GET'&&!req.headers.get('cookie')?.split(';').some(x=>x.trim().startsWith('auth-token='))){
      return render('<a target="_blank" rel="noopener" href="/login">Войти в LegalHub</a><p>После входа вернитесь на эту вкладку.</p><a href="'+route+'?uid='+id+'&amp;client='+who+'">Продолжить</a>')
    }
    const {actor,name,token}=await crmSession(req,db,c)
    const csrf=digest(['tenant-authorization',id,who,token])
    if(req.method==='GET'){
      if(!await tenantEligible({id:actor.id,organizationId:actor.organizationId}))deny()
      return render('<h1>LegalHub · '+html(name)+'</h1><p>'+clients.get(who)+' запрашивает доступ только для чтения. Проверьте права на следующем экране.</p><form method="post"><input type="hidden" name="csrf" value="'+csrf+'"><button name="allow" value="yes">Продолжить</button></form>')
    }
    const form=new URLSearchParams(await body(req))
    if(req.method!=='POST'||form.size!==2||form.get('csrf')!==csrf||form.get('allow')!=='yes')deny()
    const tickets=await send({action:'issue',actor,client:who,uid:id})
    if(tickets.length!==2||tickets.some(t=>!/^\w{64}$/.test(t)))deny()
    return new Response(null,{status:303,headers:{...headers,location:issuer(c)+'/bridge#'+[id,...tickets].join('.')}})
  }catch{return refused()}
}
async function report(db,c,actor){
  const now=new Date()
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit'}).formatToParts(now)
  const v=key=>Number(parts.find(p=>p.type===key).value)
  const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(v('year'),v('month')-13+i,1)).toISOString().slice(0,7))
  const period=month=>analyticsPeriod({month,metric:'summary'},now)
  return db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'")
    await live(tx,c,actor)
    return metricBundle(tx,actor.organizationId,period(months[0]).from,period(months[11]).to,now,months)
  },{isolationLevel:'RepeatableRead',timeout:7000,maxWait:1000})
}
export async function tenantDecision(req,db){
  try{
    const {c,keys}=config()
    if(req.method!=='POST'||req.headers.get('host')!==new URL(c.crmOrigin).host||['origin','authorization','cookie'].some(k=>req.headers.has(k)))deny()
    const q=unpack(await body(req),keys,c.crmOrigin+route+'?tenant=1',decision)
    const {actor,pin,cmd}=q.data
    keys.checkPin(pin,createPublicKey(keys.key))
    if(actor.id!==pin.id||actor.organizationId!==pin.organizationId)deny()
    const name=await live(db,c,actor)
    let result
    if(cmd.action==='authorize')result=name
    else if(cmd.action==='snapshot')result=await report(db,c,actor)
    else{
      const selectionKey=createHmac('sha256',keys.key.export({format:'der',type:'pkcs8'})).update('tenant-selection-v1:'+keys.scope).digest()
      // The signed CRM endpoint uses its own authenticated Prisma client. The
      // dedicated pilot still requires the separate role in current/source.mjs.
      const checkSource=async source=>{
        if(source===db)return live(db,c,actor)
        const [row]=await source.$queryRaw`SELECT current_setting('transaction_read_only') AS mode`
        if(row?.mode!=='on')deny()
        return live(source,c,actor)
      }
      result=await createReader(db,Date.now,{selectionKey,checkSource})(actor,cmd)
    }
    await live(db,c,actor)
    return new Response(reply(keys,q,result),{headers})
  }catch{return refused()}
}
