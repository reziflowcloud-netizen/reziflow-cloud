import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { sessionPool } from '../serving/session-pool.mjs'

test('Express response lifetime, aborted requests and admission while disconnecting',async()=>{
  let closed=0,entered=false
  const stop=Promise.withResolvers(),started=Promise.withResolvers()
  const pool=sessionPool({
    $transaction:fn=>fn(),
    async $disconnect(){
      closed++
      started.resolve()
      await stop.promise
    }
  })
  const a=new EventEmitter(),b=new EventEmitter()
  const first=pool.request(a,()=>{})
  const second=pool.request(b,()=>{})
  a.emit('finish')
  await first
  assert.equal(closed,0)
  b.emit('close')
  await started.promise
  const third=pool.request(a,()=>{entered=true;a.emit('finish')})
  await Promise.resolve()
  assert.equal(entered,false)
  stop.resolve()
  await Promise.all([second,third])
  assert.equal(closed,2)
  await assert.rejects(pool.request(b,()=>{throw Error('refusal')}))
  assert.equal(closed,3)
  const pending=Promise.withResolvers()
  let transaction
  const disconnected=pool.request(a,db=>{
    transaction=db.$transaction(()=>pending.promise)
    a.emit('close')
  })
  await disconnected
  assert.equal(closed,3)
  pending.resolve()
  await transaction
  assert.equal(closed,4)
  assert.equal(a.listenerCount('finish')+a.listenerCount('close'),0)
})
