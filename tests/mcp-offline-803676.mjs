import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {roleReasons,diagnoseRoleV2} from '../scripts/security/mcp-role-diagnostic-v2.mjs'
import {sealExactLookup,verifyLocalPins} from '../scripts/security/mcp-pin-handoff.mjs'
import {designatedPrincipalSql} from '../scripts/security/mcp-designated-principal.mjs'

test('all nine terms fail closed on omission, wrong type and combined failures',async()=>{
  const row={rolcanlogin:true,rolinherit:false,rolsuper:false,rolcreatedb:false,rolcreaterole:false,
    rolreplication:false,rolbypassrls:false,incoming_memberships:0,outgoing_memberships:0}
  assert.deepEqual(roleReasons(row),['ROLE_TERMS_PASS'])
  for(const field of Object.keys(row)){
    const copy={...row}
    delete copy[field]
    assert.match(roleReasons(copy)[0],/_MISSING$/)
    for(const value of [null,'false',undefined,-1,1.5])
      assert.match(roleReasons({...row,[field]:value})[0],/_INVALID$/)
  }
  assert.deepEqual(roleReasons({...row,rolsuper:true,rolcanlogin:false}),['LOGIN_REFUSED','SUPERUSER_REFUSED'])
  assert.deepEqual(await diagnoseRoleV2({},{}),['METADATA_UNAVAILABLE'])
})

const plan={target:'a'.repeat(64),nonce:'b'.repeat(64),operator:'fixture',
  selector:{organizationName:'Artificial',email:'actor@example.invalid'},demoHash:'c'.repeat(64)}
const key=randomBytes(32), pins={organizationId:'fixture',principalId:43}
const row={...pins,organizationStatus:'active'}
const mock=rows=>({$transaction:fn=>fn({
  $executeRawUnsafe:async()=>{},
  $queryRawUnsafe:async(sql,...args)=>{
    if(sql===designatedPrincipalSql){
      assert.deepEqual(args,['Artificial','actor@example.invalid'])
      return rows
    }
    return [{target:plan.target,actor:'fixture',original:'fixture',mode:'on',tls:true}]
  }
})})
test('no packet for missing, ambiguous, inactive, demo or wrong physical binding',async()=>{
  for(const rows of [[],[row,row],[{...row,organizationStatus:'inactive'}]])
    await assert.rejects(sealExactLookup(mock(rows),plan,key),/PRIVATE_HANDOFF_REFUSED/)
  for(const edit of [{target:'e'.repeat(64)},{demoHash:createHash('sha256').update('fixture:43').digest('hex')}])
    await assert.rejects(sealExactLookup(mock([row]),{...plan,...edit},key),/PRIVATE_HANDOFF_REFUSED/)
})
test('packet bound to local request, key, operator, target, selector, demo and proposed pins',async()=>{
  const packet=await sealExactLookup(mock([row]),plan,key)
  const verify=(ctx=plan,k=key,p=pins)=>verifyLocalPins(packet,ctx,k,p)
  assert.equal(verify(),'LOCAL_PINS_MATCH')
  for(const edit of [{operator:'other'},{nonce:'d'.repeat(64)},{target:'e'.repeat(64)},
    {demoHash:'f'.repeat(64)},{selector:{...plan.selector,email:'x@example.invalid'}},
    {selector:{...plan.selector,organizationName:'Other'}}])
    assert.throws(()=>verify({...plan,...edit}),/PRIVATE_HANDOFF_REFUSED/)
  for(const edit of [{organizationId:'other'},{principalId:42}])
    assert.throws(()=>verify(plan,key,{...pins,...edit}),/PRIVATE_HANDOFF_REFUSED/)
  assert.throws(()=>verify(plan,randomBytes(32)),/PRIVATE_HANDOFF_REFUSED/)
  packet[14]^=1
  assert.throws(()=>verify(),/PRIVATE_HANDOFF_REFUSED/)
})
import {verifyInstallationPins} from '../scripts/security/mcp-pin-handoff.mjs'
test('SQL, physical target and single hosted pilot must match the same sealed pair',async()=>{
  const packet=await sealExactLookup(mock([row]),plan,key)
  const sql={expected_crm_target_sha256:plan.target,pilot_actor_id:'43',pilot_organization_id:'fixture'}
  const p={version:4,crm:{targetHash:plan.target},sharedDemoBindingSha256:plan.demoHash,
    pilots:[{organization:'fixture',consentActorId:43}]}
  const run=()=>verifyInstallationPins(packet,plan,key,sql,p)
  assert.equal(run(),'INSTALLATION_PINS_MATCH')
  sql.pilot_actor_id='043'
  assert.throws(run)
  sql.pilot_actor_id='43'
  p.pilots[0].organization='other'
  assert.throws(run)
  p.pilots[0].organization='fixture'
  p.pilots.push(p.pilots[0])
  assert.throws(run)
})
import {sealCoordinatorTransfer} from '../scripts/security/mcp-pin-handoff.mjs'
test('offline coordinator transfer checks both private transcriptions with no SQL',()=>{
  const entry={...plan.selector,...pins,target:plan.target,operator:plan.operator,matches:1,
    status:'active',role:'admin',restrictedAccess:false}
  const run=edit=>sealCoordinatorTransfer(plan,key,entry,{...entry,...edit})
  assert.equal(verifyLocalPins(run({}),plan,key,pins),'LOCAL_PINS_MATCH')
  for(const edit of [{matches:2},{restrictedAccess:true},{principalId:44},{organizationId:'foreign'},
    {role:'employee'},{target:null},{operator:null},{email:'other@example.invalid'},{status:'inactive'}])
    assert.throws(()=>run(edit),/PRIVATE_HANDOFF_REFUSED/)
})
