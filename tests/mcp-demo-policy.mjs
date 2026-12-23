import test from 'node:test'
import assert from 'node:assert/strict'
import { isMcpDemo } from '../src/lib/mcp/demoPolicy.ts'
test('MCP demo policy denies marked and current-bound actors independently of DB role',()=>{
 const prior=process.env.SHARED_DEMO_BINDING
 try {
  delete process.env.SHARED_DEMO_BINDING
  const actor={id:7101,organizationId:'synthetic-demo-organization',role:'owner'}
  assert.equal(isMcpDemo(actor),false)
  assert.equal(isMcpDemo({...actor,sharedDemo:true}),true)
  assert.equal(isMcpDemo({...actor,sessionMode:'conference_demo',role:'employee'}),true)
  process.env.SHARED_DEMO_BINDING=actor.organizationId+':'+actor.id
  assert.equal(isMcpDemo(actor),true)
  assert.equal(isMcpDemo({...actor,organizationId:'synthetic-other-organization'}),false)
  assert.equal(isMcpDemo({...actor,id:7102}),false)
 }finally{if(prior===undefined)delete process.env.SHARED_DEMO_BINDING;else process.env.SHARED_DEMO_BINDING=prior}
})