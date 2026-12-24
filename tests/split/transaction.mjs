import assert from 'node:assert/strict'
import privateDriver from './generated-private/index.js'
import {HostedMcpPrivateStore} from '../../src/lib/mcp/hostedProfileAdmission.mjs'
import {lockedProjection,privateFacade} from '../../scripts/security/split-pilot.mjs'

// Separate phase after both workers have stopped. One restricted writer, one fixture observer.
export async function proveTransactions(owner,boot){
  const {config,attestation}=boot
  const {organizationId:org,id}=config.pin
  const raw=new privateDriver.PrismaClient({datasourceUrl:boot.privateUrl,log:[]})
  const db=privateFacade(raw,attestation)
  const store=new HostedMcpPrivateStore(db,boot.encryption)
  const snapshot=async()=>owner.$queryRaw`SELECT
    (SELECT count(*)::int FROM mcp_private."Journal" WHERE connection='rollback-proof') AS entries,
    (SELECT coalesce(sum(count),0)::int FROM analytics_private."Quota") AS quota`
  const issue=async (settings,abort=false)=>store.locked(org,async tx=>{
    const bundle=await lockedProjection(tx,settings)
    await tx.$executeRaw`INSERT INTO mcp_private."Journal" (connection,tool,outcome)
      VALUES ('rollback-proof','analytics_summary','allowed')`
    if(abort)throw Error('ABORT_AFTER_JOURNAL')
    return bundle.metrics.leads_created.value
  })
  process.env.MCP_SPLIT_FIXTURE='8041852969'
  try{
    const before=await snapshot()
    await assert.rejects(issue(config,true),/ABORT_AFTER_JOURNAL/)
    await assert.rejects(issue({...config,release:'f'.repeat(64)}),/PILOT_REFUSED/)
    assert.deepEqual(await snapshot(),before)
    assert.equal(await issue(config),10)
    const after=await snapshot()
    assert.equal(after[0].entries,1)
    assert.equal(after[0].quota,before[0].quota+2)
    // Set both adjacent minutes to avoid a wall-clock boundary in this fixture.
    const scope='actor:'+org+':'+id
    await owner.$executeRaw`INSERT INTO analytics_private."Quota" (scope,minute,count)
      SELECT ${scope},date_trunc('minute',statement_timestamp())+i*interval '1 minute',30 FROM generate_series(0,1) i
      ON CONFLICT (scope,minute) DO UPDATE SET count=30`
    const limit=await snapshot()
    await assert.rejects(issue(config),/RATE_LIMITED/)
    assert.deepEqual(await snapshot(),limit)
    await owner.$executeRaw`DELETE FROM analytics_private."Quota" WHERE scope=${scope}`
    await owner.$executeRaw`UPDATE analytics_private."Release" SET payload=jsonb_set(payload,'{metrics,leads_created,value}','99'::jsonb)
      WHERE organization=${org} AND month='synthetic-projection-v2'`
    const tampered=await snapshot()
    await assert.rejects(issue(config),/PILOT_REFUSED/)
    await owner.$executeRaw`DELETE FROM analytics_private."Release" WHERE organization=${org} AND month='synthetic-projection-v2'`
    await assert.rejects(issue(config),/PILOT_REFUSED/)
    assert.deepEqual(await snapshot(),tampered)
    console.log('SPLIT_TRANSACTION_PASS rollback quota commit tamper missing')
  }finally{delete process.env.MCP_SPLIT_FIXTURE;await raw.$disconnect()}
}
