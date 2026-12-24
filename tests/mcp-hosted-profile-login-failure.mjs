import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {hostedLoginFailureStatus} from '../src/lib/mcp/hostedProfileLoginFailure.ts'
import {HostedLoginBodyError} from '../src/lib/mcp/hostedProfileLoginBody.ts'

test('trusted quota errors retain429 across isolated bundle/realm constructors',()=>{
 const foreign=runInNewContext("Object.assign(new Error('RATE_LIMITED'),{status:429,code:'RATE_LIMITED'})")
 assert.equal(foreign instanceof Error,false)
 assert.equal(hostedLoginFailureStatus(foreign),429)
 for(const body of [400,408,413])assert.equal(hostedLoginFailureStatus(new HostedLoginBodyError(body)),body)
})
test('unknown and merely status-shaped errors remain generic503',()=>{
 for(const error of [undefined,null,new Error('synthetic'),{status:429},{code:'RATE_LIMITED'},{status:'429',code:'RATE_LIMITED'},{status:429,code:'OTHER'},{status:400,code:'RATE_LIMITED'}])assert.equal(hostedLoginFailureStatus(error),503)
})
