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

import { receiptPool } from '../serving/session-pool.mjs'

test('only P2037 before entering the receipt transaction can be retried',async()=>{
  const opts={maxWait:500,timeout:8500}
  const busy=Object.assign(new Error('synthetic'),{code:'P2037'})
  let attempts=0,sql=0
  const raw={async $transaction(fn,options){
    assert.equal(options,opts)
    if(++attempts<3)throw busy
    return fn()
  }}
  assert.equal(await receiptPool(raw,{}).$transaction(()=>++sql,opts),1)
  assert.equal(attempts,3)
  for(const kind of ['callback','commit','other','aborted']){
    attempts=0
    const db=receiptPool({async $transaction(fn){
      attempts++
      if(kind==='other')throw Object.assign(new Error(),{code:'P2028'})
      if(kind!=='aborted')await fn()
      throw busy
    }},{destroyed:kind==='aborted'})
    await assert.rejects(db.$transaction(()=>{if(kind==='callback')throw busy},opts))
    assert.equal(attempts,1)
  }
  attempts=0
  const unavailable=receiptPool({async $transaction(){
    attempts++
    throw Object.assign(new Error(),{errorCode:'P2037'})
  }},{})
  const start=performance.now()
  await assert.rejects(unavailable.$transaction(()=>++sql,opts))
  assert.ok(attempts>1&&attempts<=6)
  assert.ok(performance.now()-start<2500)
  assert.equal(sql,1)
})

test('GET SSE retains HTTP but no idle database backend',async()=>{
  const closed=Promise.withResolvers()
  const pool=sessionPool({$disconnect:closed.resolve})
  const res=new EventEmitter()
  let returned=false
  const pending=pool.request(res,()=>res.emit('legalhub:mcp-get-ready')).then(()=>{returned=true})
  await closed.promise
  assert.equal(returned,false)
  res.emit('close')
  await pending
  assert.equal(returned,true)
})
