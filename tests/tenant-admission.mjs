import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createHash } from 'node:crypto'
import { executeAdmission } from '../scripts/tenant-admission.mjs'

test('trusted operator checks both endpoints, peer, actor, previous admission and matching plan before CAS', async () => {
  const { publicKey } = generateKeyPairSync('ed25519')
  const { privateKey } = generateKeyPairSync('ed25519')
  const peer = publicKey.export({type:'spki',format:'pem'})
  const peerSha256 = createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex')
  const issuer = 'https://mcp.example.test/api/legalhub', crmOrigin = 'https://crm.example.test'
  const config = { enabled:true, issuer, crmOrigin, pilot:'TestRezidents', pin:{id:5,organizationId:'pilot'} }
  const bridge = { config, tenantAccess:{enabled:true,peer}, signing:privateKey.export({type:'pkcs8',format:'pem'}) }
  const target = { issuer, crmOrigin, peerSha256, organizationId:'fixture-a', id:6 }
  const base = { bridge, target, action:'admit' }
  let state = null, writes = 0
  const api = {
    async tenantAdmitted(org){assert.equal(org,target.organizationId);return state},
    async tenantAdmission(entry,on){
      if(on ? state !== null : entry.reference !== state.reference) return false
      state = on ? entry : null
      writes++
      return true
    },
  }
  const run = (input,command='plan') => executeAdmission(command,input,api)
  for(const patch of [{id:5},{organizationId:'pilot'},{issuer:crmOrigin},{peerSha256:'0'.repeat(64)}]){
    await assert.rejects(run({...base,target:{...target,...patch}}))
  }
  await assert.rejects(run({...base,bridge:{...bridge,tenantAccess:{enabled:false,peer}}}))
  const plan = await run(base)
  assert.equal(Object.keys(plan).sort().join(','),'action,planHash,reference,target')
  assert.deepEqual(plan.target,target)
  const apply = {bridge,...plan}
  for(const patch of [{reference:'different-reference'},{target:{...target,id:7}},{planHash:'wrong'}]){
    await assert.rejects(run({...apply,...patch},'apply'))
  }
  assert.equal(writes,0)
  assert.equal((await run(apply,'apply')).verified,true)
  await assert.rejects(run(apply,'apply'))
  const revoke = await run({...base,action:'revoke'})
  assert.equal(revoke.reference,plan.reference)
  state.reference = 'replacement-reference'
  await assert.rejects(run({...revoke,bridge},'apply'))
  assert.equal(writes,1)
  const fresh = await run({...base,action:'revoke'})
  assert.equal((await run({...fresh,bridge},'apply')).verified,true)
  assert.equal(state,null)
  assert.equal(writes,2)
})
