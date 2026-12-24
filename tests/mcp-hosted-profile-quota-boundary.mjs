import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {runInNewContext} from 'node:vm'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
const state={lookups:0,error:null},symbol=Symbol.for('legalhub.synthetic.login-quota-boundary')
globalThis[symbol]=state
const fixtures={
 '@/lib/mcp/hostedProfile.mjs':`export const hostedProfileConfig=()=>({profile:{pilots:[]}})`,
 '@/lib/mcp/hostedProfileAuth':`export const hostedProfileAppIngress=async()=>true;export const hostedPilotActor=()=>false;export const hostedProfileAuthRead=async()=>{globalThis[Symbol.for('legalhub.synthetic.login-quota-boundary')].lookups++;throw Error('UNEXPECTED_PASSWORD_LOOKUP')}`,
 '@/lib/mcp/hostedProfileLoginQuota':`export const hostedProfileLoginQuota=async()=>{throw globalThis[Symbol.for('legalhub.synthetic.login-quota-boundary')].error}`,
 '@/lib/prisma':`export const prisma={}`,
 '@/lib/auth':`export const signToken=async()=>{throw Error('UNEXPECTED_SESSION_WRITE')}`,
}
const hooks=registerHooks({resolve(id,context,next){
 if(Object.hasOwn(fixtures,id))return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fixtures[id])}
 if(id==='next/server'||id==='next/headers')return next(id+'.js',context)
 if(id.startsWith('@/'))return next(new URL('../src/'+id.slice(2)+(id.endsWith('.mjs')||id.endsWith('.ts')?'':'.ts'),import.meta.url).href,context)
 if(id.startsWith('.')&&context.parentURL?.endsWith('.ts')&&!/\.[cm]?[jt]sx?$/.test(id))return next(id+'.ts',context)
 return next(id,context)
}})
const {POST}=await import('../src/app/api/auth/login/route.ts')
hooks.deregister()
const originalMode=process.env.MCP_HOSTED_PROFILE_MODE
const request=()=>new Request('https://synthetic.invalid/api/auth/login',{method:'POST',headers:{Origin:'https://synthetic.invalid','Content-Type':'application/json'},body:JSON.stringify({email:'synthetic@example.test',password:'synthetic-password'})})
test('actual handler preserves trusted cross-bundle quota429; former local-instance predicate produced503',async()=>{
 process.env.MCP_HOSTED_PROFILE_MODE='dedicated-readonly-v1'
 try{
  const foreign=runInNewContext("Object.assign(new Error('synthetic quota'),{status:429,code:'RATE_LIMITED'})")
  assert.equal(foreign instanceof AnalyticsError,false)
  const formerPredicateStatus=foreign instanceof AnalyticsError&&foreign.status===429?429:503
  assert.equal(formerPredicateStatus,503)
  state.error=foreign
  const response=await POST(request());assert.equal(response.status,429);assert.deepEqual(await response.json(),{error:'REQUEST_UNAVAILABLE'});assert.equal(state.lookups,0)
  console.log('HOSTED_QUOTA_HANDLER_BOUNDARY_PASS actual POST429 for synthetic foreign error; historical predicate503 reproduced, not a retrospective A8 HTTP-status claim')
 }finally{if(originalMode===undefined)delete process.env.MCP_HOSTED_PROFILE_MODE;else process.env.MCP_HOSTED_PROFILE_MODE=originalMode}
})
test('actual handler keeps unknown synthetic quota failure generic503 before lookup',async()=>{
 process.env.MCP_HOSTED_PROFILE_MODE='dedicated-readonly-v1'
 try{state.error={status:429,code:'UNTRUSTED_OTHER'};const response=await POST(request());assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'REQUEST_UNAVAILABLE'});assert.equal(state.lookups,0)}finally{if(originalMode===undefined)delete process.env.MCP_HOSTED_PROFILE_MODE;else process.env.MCP_HOSTED_PROFILE_MODE=originalMode}
})
