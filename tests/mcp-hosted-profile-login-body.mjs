import test from 'node:test'
import assert from 'node:assert/strict'
import {hostedProfileLoginBody} from '../src/lib/mcp/hostedProfileLoginBody.ts'
const request=body=>new Request('https://public-unit.invalid/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
test('new hosted login reads exactly two string fields without Content-Length',async()=>{
 assert.deepEqual(await hostedProfileLoginBody(request({email:'synthetic@example.test',password:'public-unit-only'})),{email:'synthetic@example.test',password:'public-unit-only'})
 for(const body of [{email:'synthetic@example.test',password:'public-unit-only',admin:true},{email:1,password:'test'},{email:'synthetic@example.test',password:null},[],{}])await assert.rejects(hostedProfileLoginBody(request(body)),e=>e.status===400)
})
test('new hosted login refuses excessive announced and actual streamed bytes',async()=>{
 let canceled=false
 const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(2049))},cancel(){canceled=true}})
 await assert.rejects(hostedProfileLoginBody(new Request('https://public-unit.invalid',{method:'POST',headers:{'content-type':'application/json'},body,duplex:'half'})),e=>e.status===413)
 assert.equal(canceled,true)
 await assert.rejects(hostedProfileLoginBody(new Request('https://public-unit.invalid',{method:'POST',headers:{'content-type':'application/json','content-length':'2049'},body:'{}'})),e=>e.status===413)
})
test('new hosted login has an absolute stream deadline and cancels stalled input',async()=>{
 let canceled=false
 const body=new ReadableStream({cancel(){canceled=true}}),start=Date.now()
 await assert.rejects(hostedProfileLoginBody(new Request('https://public-unit.invalid',{method:'POST',headers:{'content-type':'application/json'},body,duplex:'half'})),e=>e.status===408)
 assert.equal(canceled,true);assert.ok(Date.now()-start<3000)
})
