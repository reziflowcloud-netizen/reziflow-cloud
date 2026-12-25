import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {assertIdentityEnvironment} from '../../serving/identity.mjs'
export async function installIdentity(db,root,actor){
  const role='legalhub_testrezidents_identity'
  for(const name of ['DIRECT_URL','DATABASE_URL','ADMIN_PASSWORD','OTHER_CREDENTIAL']){
    const child=spawnSync(process.execPath,['--input-type=module','-e',
      "import {assertIdentityEnvironment as check} from './serving/identity.mjs';try{check()}catch{process.exit(2)}"],{env:{[name]:'invalid'}})
    assert.equal(child.status,2)
  }
  function sql(user,input,ok=true){
    const r=spawnSync('psql',['-XAtq','-v','ON_ERROR_STOP=1','-h',root+'/socket','-p','25431','-U',user,'-v','actor='+actor.id,'-v','tenant='+actor.organizationId,'crm_fixture'],{input,encoding:'utf8'})
    if(ok&&r.status!==0)console.log('IDENTITY_SQL',r.stderr.match(/ERROR: [a-z ]+/i)?.[0])
    if(ok)assert.equal(r.status,0)
    else assert.match(r.stderr,/permission denied|read-only transaction/)
    return r.stdout.trim()
  }
  const ddl=readFileSync('serving/review/identity.sql','utf8').replace(/^\uFEFF/,'')
  sql('synthetic','BEGIN; SET LOCAL ROLE fixture_manager;\n'+ddl.replace('GRANT USAGE','RESET ROLE; GRANT USAGE')+'\nALTER ROLE '+role+' LOGIN; COMMIT;')
  assert.equal(sql(role,'SELECT id FROM "User";SELECT id FROM "Organization"'),actor.id+'\n'+actor.organizationId)
  for(const query of ['SELECT email FROM "User"','SELECT id FROM "Lead"','SELECT id FROM "Client"','UPDATE "User" SET role=role','DELETE FROM "Organization"','INSERT INTO "User" DEFAULT VALUES']){
    sql(role,'BEGIN READ WRITE;'+query,false)
  }
  const [pin]=await db.$queryRaw`SELECT r.oid::text AS id,r.rolname::text AS role,
    m.oid::text AS manager,m.rolname::text AS "managerName",g.oid::text AS bootstrap,g.rolname::text AS "bootstrapName"
    FROM pg_roles r,pg_roles m,pg_roles g WHERE r.rolname=${role} AND m.rolname='fixture_manager' AND g.oid=10`
  console.log('IDENTITY_MINIMUM_ROWS_COLUMNS_WRITES_ENV_PASS')
  return pin
}
