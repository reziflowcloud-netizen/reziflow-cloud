import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { randomBytes,randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import {signToken} from '../src/lib/authToken.ts'
import { PrismaClient } from '@prisma/client'
import { McpPrivateStore } from '../src/lib/mcp/privateStore.mjs'
import { createAnalyticsService } from '../src/lib/analytics/service.ts'
import { PostgresAnalyticsReleaseStore } from '../src/lib/analytics/releaseStore.ts'
import { syntheticCrmAdapter } from '../scripts/synthetic-crm-adapter.mjs'

const target=new URL(process.env.ANALYTICS_QA_URL||'about:blank'),privateTarget=new URL(process.env.ANALYTICS_LEDGER_QA_URL||'about:blank')
for(const url of [target,privateTarget]){assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port&&url.port!=='5432');assert.equal(url.search+url.hash,'')}
assert.equal(target.pathname,'/analytics_qa');assert.equal(privateTarget.pathname,'/analytics_release_qa')
const db=new PrismaClient({datasourceUrl:target.href}),ledger=new PrismaClient({datasourceUrl:privateTarget.href}),issuer='https://synthetic.example.test'
process.env.JWT_SECRET=randomBytes(48).toString('base64url');process.env.NODE_ENV='production';process.env.MCP_ENABLED='true';process.env.MCP_DATA_MODE='synthetic';process.env.MCP_CRM_ORIGIN=issuer
test.after(async()=>{await db.$disconnect();await ledger.$disconnect()})
test('real CRM password login handler, secure cookies and live connection settings',async()=>{
  const org=await db.organization.create({data:{name:'ARTIFICIAL Login Test',slug:'login-'+randomUUID()}}),password=randomBytes(20).toString('base64url')
  const user=await db.user.create({data:{organizationId:org.id,name:'ARTIFICIAL',role:'owner',email:randomUUID()+'@example.test',password:await bcrypt.hash(password,12)}})
  const store=new McpPrivateStore(ledger,randomBytes(32).toString('base64')),analytics=createAnalyticsService(db,new PostgresAnalyticsReleaseStore(ledger))
  const adapter=syntheticCrmAdapter({db,store,analytics,issuer})
  const server=createServer(async(req,res)=>{try{const chunks=[];for await(const chunk of req)chunks.push(chunk);if(!await adapter.handle(req,res,chunks.length?Buffer.concat(chunks):undefined)){res.statusCode=404;res.end()}}catch{res.statusCode=503;res.end()}})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const post=(path,body,cookie)=>fetch(origin+path,{method:'POST',headers:{Origin:issuer,'X-Forwarded-Host':'synthetic.example.test','X-Forwarded-Proto':'https','Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)})
  try{
    const wrong=await post('/api/auth/login',{email:user.email,password:'wrong'});assert.equal(wrong.status,401);assert.equal(wrong.headers.get('set-cookie'),null)
    const response=await post('/api/auth/login',{email:user.email,password});assert.equal(response.status,200)
    const header=response.headers.get('set-cookie');assert.match(header,/Secure/);assert.match(header,/HttpOnly/);assert.match(header,/SameSite=Lax/);assert.doesNotMatch(header,/Domain=/i)
    let cookie=header.split(';')[0]
    assert.equal((await post('/api/mcp-connections',{action:'configure',enabled:true})).status,403)
    assert.equal((await post('/api/mcp-connections',{action:'configure',enabled:true},cookie)).status,200)
    const status=await fetch(origin+'/api/mcp-connections',{headers:{Cookie:cookie}});assert.equal(status.status,200);assert.equal((await status.json()).enabled,true)
    // Execute the actual settings handler without middleware: a valid marked
    // session must not inherit its unchanged owner's database authority.
    const marked=await signToken({id:user.id,organizationId:org.id,sessionVersion:0,role:'owner',sharedDemo:true})
    assert.equal((await fetch(origin+'/api/mcp-connections',{headers:{Cookie:'auth-token='+marked}})).status,403)
    assert.equal((await post('/api/mcp-connections',{action:'configure',enabled:true},'auth-token='+marked)).status,403)
    const logout=await post('/api/auth/logout',{},cookie);assert.equal(logout.status,200);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/)
    assert.equal((await fetch(origin+'/api/mcp-connections')).status,403)
    const again=await post('/api/auth/login',{email:user.email,password});assert.equal(again.status,200);cookie=again.headers.get('set-cookie').split(';')[0]
    await db.user.update({where:{id:user.id},data:{sessionVersion:1}})
    assert.equal((await fetch(origin+'/api/mcp-connections',{headers:{Cookie:cookie}})).status,403)
    assert.equal((await fetch(origin+'/_next/image')).status,404)
    console.log('REAL_CRM_PASSWORD_LOGIN_PASS bcrypt DB lookup; actual handler; Secure HttpOnly host-only cookie; stale session denied; no pre-signed session fixture')
  }finally{await new Promise(resolve=>server.close(resolve))}
})
