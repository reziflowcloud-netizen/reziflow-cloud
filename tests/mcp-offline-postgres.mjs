import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {diagnoseRoleV2} from '../scripts/security/mcp-role-diagnostic-v2.mjs'
import {openLocalPins,sealExactLookup,verifyLocalPins} from '../scripts/security/mcp-pin-handoff.mjs'

// Imported only after the parent synthetic marker + disposable loopback schema checks.
export async function exerciseOffline(db,target,Client,plan,pins,pass) {
  const cases=[
    ['','ROLE_TERMS_PASS'],['NOLOGIN','LOGIN_REFUSED'],['INHERIT','INHERIT_REFUSED'],
    ['SUPERUSER','SUPERUSER_REFUSED'],['CREATEDB','CREATEDB_REFUSED'],
    ['CREATEROLE','CREATEROLE_REFUSED'],['REPLICATION','REPLICATION_REFUSED'],
    ['BYPASSRLS','BYPASSRLS_REFUSED'],['','MEMBER_OF_REFUSED'],['','HAS_MEMBERS_REFUSED']
  ]
  await db.$executeRawUnsafe('CREATE ROLE fixture_peer NOLOGIN')
  for(const [flag,reason] of cases){
    const url=new URL(target)
    url.username='fixture_subject'
    url.password=randomBytes(32).toString('hex')
    url.searchParams.set('connection_limit','1')
    await db.$executeRawUnsafe("CREATE ROLE fixture_subject LOGIN NOINHERIT PASSWORD '"+url.password+"'")
    const session=new Client({datasourceUrl:url.href,log:[]})
    try {
      await session.$queryRawUnsafe('SELECT 1')
      if(flag) await db.$executeRawUnsafe('ALTER ROLE fixture_subject '+flag)
      if(reason==='MEMBER_OF_REFUSED') await db.$executeRawUnsafe('GRANT fixture_peer TO fixture_subject')
      if(reason==='HAS_MEMBERS_REFUSED') await db.$executeRawUnsafe('GRANT fixture_subject TO fixture_peer')
      const result=await diagnoseRoleV2(session,{role:'fixture_subject',database:'analytics_qa'})
      console.log(JSON.stringify({event:'ROLE_FIXTURE',reason,result}))
      assert.deepEqual(result,[reason])
    } finally { await session.$disconnect() }
    await db.$executeRawUnsafe('DROP ROLE fixture_subject')
    pass(reason)
  }
  await db.$executeRawUnsafe('DROP ROLE fixture_peer')
  const key=randomBytes(32)
  const packet=await sealExactLookup(db,plan,key)
  assert.deepEqual(openLocalPins(packet,plan,key),pins)
  assert.equal(verifyLocalPins(packet,plan,key,pins),'LOCAL_PINS_MATCH')
  await assert.rejects(sealExactLookup(db,{...plan,operator:'wrong'},key),/PRIVATE_HANDOFF_REFUSED/)
  pass('sealed-exact-operator-pins')
}
