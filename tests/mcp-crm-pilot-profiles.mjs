import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {prepareCrmPilotProfiles,createCrmPilotClients,crmProfilesFromHostedConfig,namedCrmPilotActor,assertNamedCrmPilotAdmin,assertNamedCrmReadResult,assertCrmPilotDbScope} from '../src/lib/mcp/crmPilotProfiles.ts'
const sha=value=>createHash('sha256').update(value).digest('hex')
const ca=resolve('certs/supabase-prod-ca-2021.pem'),caHash=sha(readFileSync(ca))
const config={testTransport:false,profile:{pilots:[{organization:'synthetic-named-org',consentActorId:101}]}}
function descriptors(){return ['web-auth','analytics-reader'].map((purpose,i)=>{
 const role='synthetic_crm_'+i,u=new URL('postgresql://synthetic@direct.synthetic.invalid:5432/analytics_qa')
 u.username=role;u.password='synthetic-only-password';for(const [k,v] of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:ca,connection_limit:'1',connect_timeout:'5',pool_timeout:'5',socket_timeout:'5'}))u.searchParams.set(k,v)
 return {purpose,status:'ready',role,username:role,datasourceUrl:u.href,targetHash:'a'.repeat(64),bindingKind:'hosted-cluster-oid-name-v1',routeHash:sha([u.hostname,u.port,u.pathname].join('|')),caSha256:caHash,poolLimit:1}
})}
const allowed={id:101,organizationId:'synthetic-named-org',role:'admin',restrictedAccess:false,sessionVersion:0,organization:{status:'active'}}
test('missing profiles are UNKNOWN without constructing a client or asserting live NOLOGIN',()=>{
 let count=0
 const actual=createCrmPilotClients([{purpose:'web-auth',status:'missing'},{purpose:'analytics-reader',status:'missing'}],'b'.repeat(64),()=>{count++;throw Error('UNEXPECTED_ALLOCATION')})
 assert.deepEqual(actual,{status:'UNKNOWN',reason:'MISSING_LOCAL_PROFILE',missing:['web-auth','analytics-reader']});assert.equal(count,0)
})
test('the actual factory allocates exactly one raw auth and reader client after both profiles validate',()=>{
 const values=[];const actual=createCrmPilotClients(descriptors(),'b'.repeat(64),options=>{const client={index:values.length};values.push(options);return client})
 assert.equal(actual.status,'READY');assert.equal(values.length,2);assert.notEqual(actual.auth,actual.reader);assert.deepEqual(values.map(x=>x.log),[[],[]])
})
test('foreign targets, legacy binding kind, extra fields, duplicate purposes and unpinned routes refuse before allocation',()=>{
 for(const edit of [p=>{p[1].targetHash='c'.repeat(64)},p=>{p[0].targetHash='b'.repeat(64)},p=>{p[0].bindingKind='window-system-id-db-oid-v1'},p=>{p[0].unknownFallback='blocked'},p=>{p[1].purpose='web-auth'},p=>{p[0].routeHash='d'.repeat(64)},p=>{p[0].caSha256='d'.repeat(64)}]){
  const p=descriptors();edit(p);let allocated=0;assert.throws(()=>createCrmPilotClients(p,'b'.repeat(64),()=>{allocated++;return{}}),/^Error: MCP_CRM_PROFILE_REFUSED$/);assert.equal(allocated,0)
 }
})
test('v3 pooler transport pins separate login username and project, leaving session role distinct',()=>{
 const p=descriptors(),project='abcdefghijklmnopqrst'
 for(const d of p){const u=new URL(d.datasourceUrl);u.hostname='pooler.synthetic.invalid';u.username=d.role+'.'+project;d.username=decodeURIComponent(u.username);d.datasourceUrl=u.href;d.transport={kind:'supavisor-session',username:d.username,projectRef:project};d.routeHash=sha([u.hostname,u.port,u.pathname,'supavisor-session',project].join('|'))}
 assert.equal(prepareCrmPilotProfiles(p,'b'.repeat(64)).status,'READY')
 const bad=structuredClone(p);bad[1].transport.projectRef='tsrqponmlkjihgfedcba';assert.throws(()=>prepareCrmPilotProfiles(bad,'b'.repeat(64)),/MCP_CRM_PROFILE_REFUSED/)
 const implicit=structuredClone(p);delete implicit[0].transport;assert.throws(()=>prepareCrmPilotProfiles(implicit,'b'.repeat(64)),/MCP_CRM_PROFILE_REFUSED/)
})
test('real serving profiles require a single named pilot before client allocation; legacy synthetic pair is retained',()=>{
 assert.equal(namedCrmPilotActor(config,101,'synthetic-named-org'),true)
 assert.equal(namedCrmPilotActor(config,102,'synthetic-named-org'),false)
 assert.equal(namedCrmPilotActor({...config,profile:{pilots:[...config.profile.pilots,{organization:'other',consentActorId:202}]}},101,'synthetic-named-org'),false)
 assert.throws(()=>crmProfilesFromHostedConfig({...config,profile:{pilots:[{},{}]}}),/MCP_CRM_PROFILE_REFUSED/)
 assert.equal(namedCrmPilotActor({testTransport:true,profile:{pilots:[...config.profile.pilots,{organization:'other',consentActorId:202}]}},202,'other'),true)
})
test('named capability precheck uses exact actor and tenant and only auth-granted columns',async()=>{
 let input
 await assertNamedCrmPilotAdmin({user:{findFirst:async q=>{input=q;return allowed}}},config)
 assert.deepEqual(input.where,{id:101,organizationId:'synthetic-named-org'})
 assert.deepEqual(Object.keys(input.select).sort(),['id','organization','organizationId','restrictedAccess','role','sessionVersion'])
 for(const row of [null,{...allowed,role:'employee'},{...allowed,restrictedAccess:true},{...allowed,organization:{status:'suspended'}},{...allowed,sharedDemo:true}])await assert.rejects(assertNamedCrmPilotAdmin({user:{findFirst:async()=>row}},config),/MCP_NAMED_PILOT_REFUSED/)
 await assertNamedCrmPilotAdmin({user:{findFirst:async()=>({...allowed,role:'owner'})}},config)
})
test('current callback projection rejects foreign principal, another organization and lost capability',()=>{
 assertNamedCrmReadResult(allowed,config);assertNamedCrmReadResult({sessionVersion:0,role:'admin',restrictedAccess:false},config);assertNamedCrmReadResult(undefined,config)
 for(const row of [{...allowed,id:202},{...allowed,organizationId:'other'},{id:'other',status:'active'},{...allowed,role:'employee'},{...allowed,sharedDemo:true}])assert.throws(()=>assertNamedCrmReadResult(row,config),/MCP_NAMED_PILOT_REFUSED/)
})

function policyRows(kind='auth',baseline=false){
 const tables=kind==='auth'?['User','Organization']:['Organization','User','Lead','Client','Case','Service','Task']
 return tables.flatMap(table=>[
  ...['allow','fence'].map(mode=>({table,rls:true,owner:false,name:`legalhub_crm_pilot_${kind}_${mode}_v2`,command:'r',permissive:mode==='allow',rolesExact:true,publicOnly:false,withCheckAbsent:true,predicateMatches:true,legacyMatches:false})),
  ...(baseline?[{table,rls:true,owner:false,name:'legalhub_reader_v1',command:'r',permissive:true,rolesExact:false,publicOnly:true,withCheckAbsent:true,predicateMatches:false,legacyMatches:true}]:[]),
 ])
}
function scopeTx(rows,callable=false){let calls=0;return {$queryRaw:async()=>++calls===1?rows:[{unsafe:callable}]}}
test('DB scope attestation requires exact immutable auth and reader policy pairs',async()=>{
 await assertCrmPilotDbScope(scopeTx(policyRows()),'auth',config)
 await assertCrmPilotDbScope(scopeTx(policyRows('reader')),'reader',config)
 await assertCrmPilotDbScope(scopeTx(policyRows('reader',true)),'reader',config)
})
test('DB scope attestation refuses RLS, ownership, principal and OR/PUBLIC policy drift',async()=>{
 for(const field of ['rls','owner','rolesExact','withCheckAbsent','predicateMatches','command','name','permissive']){
  const rows=policyRows();rows[0][field]=field==='owner'?true:field==='command'?'*':field==='name'?'unknown':false
  await assert.rejects(assertCrmPilotDbScope(scopeTx(rows),'auth',config),/MCP_CRM_DB_SCOPE_REFUSED/)
 }
 const rows=policyRows();rows.push({...rows[0],name:'public_unqualified'})
 await assert.rejects(assertCrmPilotDbScope(scopeTx(rows),'auth',config),/MCP_CRM_DB_SCOPE_REFUSED/)
})
test('known PUBLIC reader baseline must match exact role-only shape; callable definers and owned functions refuse',async()=>{
 for(const field of ['publicOnly','legacyMatches','withCheckAbsent','rls','name']){
  const rows=policyRows('reader',true);rows[2][field]=field==='name'?'unknown':false
  await assert.rejects(assertCrmPilotDbScope(scopeTx(rows),'reader',config),/MCP_CRM_DB_SCOPE_REFUSED/)
 }
 await assert.rejects(assertCrmPilotDbScope(scopeTx(policyRows(),true),'auth',config),/MCP_CRM_DB_SCOPE_REFUSED/)
})
