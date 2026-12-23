import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { mkdtempSync,readFileSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join,dirname,resolve,basename } from 'node:path'
import { workControl,digest,writeJson } from '../scripts/work-pilot/control.mjs'

test('Work handoff authenticates once, starts on browser signal, never extends, protects credentials and stop',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'legalhub-work-control-')),stateFile=join(dir,'state.json'),issuer='https://synthetic.example.test',code='artificial-one-use-code',records=[]
  let now=Date.now(),stops=0
  writeJson(stateFile,{phase:'armed',claimed:false,armExpiresAt:now+86400000})
  const config={activationHash:digest(code),clients:[{client_id:'fake-public-client'}],actors:[{alias:'A',email:'artificial@example.test',password:'fake-password',expectedLeads:10}]}
  const options={config,stateFile,issuer,evidence:async()=>({events:[]}),stop:async()=>{stops++;return {allGrantsRevoked:true}},record:(...args)=>records.push(args),clock:()=>now}
  let control=workControl(options)
  const server=createServer(async(req,res)=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);if(!await control.handle(req,res,Buffer.concat(chunks).toString('utf8'))){res.statusCode=404;res.end()}})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port
  const call=(path,body,cookie,origin=issuer)=>fetch(base+'/work/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
  try{
    assert.equal((await call('credentials',{})).status,403)
    assert.equal((await call('unlock',{code:'wrong'})).status,403)
    assert.equal((await call('unlock',{code},undefined,'https://foreign.example')).status,403)
    const wins=await Promise.all([call('unlock',{code}),call('unlock',{code})]);assert.deepEqual(wins.map(r=>r.status).sort(),[200,403])
    const header=wins.find(r=>r.status===200).headers.get('set-cookie');assert.match(header,/__Host-work-pilot=/);assert.match(header,/Secure; HttpOnly; SameSite=Strict/);assert.doesNotMatch(header,/Domain=/)
    const cookie=header.split(';')[0]
    assert.equal((await call('status',undefined,cookie)).status,200)
    assert.equal((await call('credentials',{},cookie)).status,403)
    now+=3600000;const start=await call('start',{},cookie);assert.equal(start.status,200)
    assert.equal(Date.parse((await start.json()).expiresAt),now+6*3600000)
    control=workControl(options) // owned gateway reload, same browser cookie/deadline
    assert.equal((await call('status',undefined,cookie)).status,200)
    assert.equal((await call('start',{},cookie)).status,409)
    assert.equal((await call('credentials',{},cookie)).status,200)
    assert.equal((await call('mark',{phase:'before_chatgpt'},cookie)).status,200)
    assert.equal((await call('mark',{phase:'secret request body'},cookie)).status,400)
    assert.equal((await call('stop',{},cookie,'https://foreign.example')).status,403);assert.equal(stops,0)
    now+=6*3600000+1;assert.equal((await call('credentials',{},cookie)).status,403)
    assert.equal((await call('stop',{},cookie)).status,200);assert.equal(stops,1)
    assert.ok(!JSON.stringify(records).includes(code));assert.ok(!readFileSync(stateFile,'utf8').includes('password'))
  }finally{await new Promise(resolve=>server.close(resolve));assert.equal(dirname(resolve(dir)),resolve(tmpdir()));assert.ok(basename(dir).startsWith('legalhub-work-control-'));rmSync(dir,{recursive:true})}
})
