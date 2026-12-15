import assert from 'node:assert/strict'
import test from 'node:test'
import {randomBytes} from 'node:crypto'
import {McpPrivateStore} from '../src/lib/mcp/privateStore.mjs'
test('encrypted OAuth artifacts reject row/model substitution, key changes and corruption',()=>{
  const key=randomBytes(32).toString('base64'),store=new McpPrivateStore({},key),context='AccessToken:'+'a'.repeat(64),value={synthetic:'artificial-token-material'}
  const sealed=store.seal(value,context)
  assert.deepEqual(store.open(sealed,context),value)
  assert.throws(()=>store.open(sealed,'RefreshToken:'+'a'.repeat(64)))
  assert.throws(()=>store.open(sealed,'AccessToken:'+'b'.repeat(64)))
  assert.throws(()=>new McpPrivateStore({},randomBytes(32).toString('base64')).open(sealed,context))
  const data=Buffer.from(sealed.slice(3),'base64');data[data.length-1]^=1
  assert.throws(()=>store.open('v2.'+data.toString('base64'),context))
  assert.throws(()=>store.open(sealed.slice(3),context),'No silent legacy envelope fallback')
  assert.throws(()=>store.seal(value))
})
