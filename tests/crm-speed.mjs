import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

// The fixture proxy is loopback-only, SSL disabled only on this disposable DB.
// Count Execute and simple Query messages. Retain neither statements nor parameters.
export function countQueries(socket, bump) {
  let startup=true, left=0, prefix=Buffer.alloc(0)
  socket.on('data',chunk=>{
    let buf=prefix.length?Buffer.concat([prefix,chunk]):chunk
    prefix=Buffer.alloc(0)
    while(buf.length){
      if(left){
        const n=Math.min(left,buf.length)
        left-=n
        buf=buf.subarray(n)
        continue
      }
      const header=startup?4:5
      if(buf.length<header){prefix=Buffer.from(buf);break}
      const count=buf.readUInt32BE(header-4)
      assert.ok(count>=4)
      if(!startup && (buf[0]===69 || buf[0]===81))bump()
      startup=false
      left=count-4
      buf=buf.subarray(header)
    }
  })
}

export async function speed({context,page,db,timing,origin,a,b,owner,queries}) {
  const org=a.id, base={organizationId:org,assignedToId:owner.id}
  const create=n=>Array.from({length:n},()=>randomUUID())
  const clients=create(500),cases=create(1500),leads=create(900)
  const employee=await db.employee.create({data:{organizationId:org,name:'Speed employee'}})
  const service=await db.service.create({data:{organizationId:org,name:'Synthetic Service'}})
  const section=await db.customSection.create({data:{organizationId:org,scope:'case',title:'Fixture',fields:{create:create(8).map(label=>({label}))}},include:{fields:true}})
  const foreign=await db.customSection.create({data:{organizationId:b.id,scope:'case',title:'Foreign',fields:{create:{label:'Foreign'}}},include:{fields:true}})
  await db.client.createMany({data:clients.map(id=>({...base,id,firstName:'Synthetic',lastName:'Speed'}))})
  await db.case.createMany({data:cases.map((id,i)=>({...base,id,clientId:clients[i%clients.length],caseNumber:'SpeedCase'+i,serviceId:service.id,employeeId:i%2?null:employee.id}))})
  await db.lead.createMany({data:leads.map(id=>({...base,id,fullName:'Synthetic SpeedLead'}))})
  await db.leadMessage.createMany({data:leads.map(leadId=>({leadId,organizationId:org,text:'Fixture',sentAt:new Date()}))})
  const samples=new Map()
  function record(label,i,ms,sql,bytes,requests){
    if(i<2)return
    if(!samples.has(label))samples.set(label,[])
    samples.get(label).push({ms,sql,bytes,requests})
  }
  timing.set(20)
  await page.setViewportSize({width:1440,height:900})
  await page.goto(origin+'/dashboard')
  const rows={cases:'Synthetic Speed',leads:'Synthetic SpeedLead',clients:'Synthetic Speed'}
  for(let i=0;i<22;i++)for(const [name,label] of Object.entries(rows)){
    if(i===0)console.log('WARMUP',name)
    const link=page.locator('a[href="/'+name+'"]:visible').first()
    await link.waitFor({timeout:5000})
    const replies=[]
    const listen=r=>{if(new URL(r.url()).pathname.startsWith('/api/'))replies.push(r)}
    page.on('response',listen)
    await link.evaluate((el,{name,label})=>{
      window.fixtureClick=null
      el.addEventListener('click',()=>{
        const start=performance.now()
        const frame=()=>{
          if(location.pathname==='/'+name && document.body.innerText.includes(label)){
            window.fixtureClick=performance.now()-start
            return
          }
          if(performance.now()-start<12000)requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      },{once:true})
    },{name,label})
    const count=queries()
    await link.click()
    await page.waitForURL('**/'+name+'*',{timeout:10000})
    await page.getByText(label,{exact:true}).filter({visible:true}).first().waitFor({timeout:12000})
    await page.waitForFunction(()=>window.fixtureClick!==null,undefined,{timeout:12000})
    const elapsed=await page.evaluate(()=>window.fixtureClick),sql=queries()-count
    assert.ok(elapsed>0)
    page.off('response',listen)
    const list=replies.find(r=>new URL(r.url()).pathname==='/api/'+name)
    assert.equal(list?.status(),200,name)
    const body=await list.body()
    assert.equal(JSON.parse(body).length,{cases:1500,clients:500,leads:900}[name])
    record(name+'-click',i,elapsed,sql,body.length,replies.length)
    if(name==='cases'){
      const changed=page.waitForResponse(r=>r.url().includes('/api/cases?')&&r.url().includes('employee'))
      let lookups=0
      const observe=r=>{if(['/api/statuses','/api/employees'].includes(new URL(r.url()).pathname))lookups++}
      page.on('request',observe)
      await page.locator('select:visible').filter({has:page.locator('option[value="employee:'+employee.id+'"]')}).selectOption('employee:'+employee.id)
      assert.equal((await (await changed).json()).length,750)
      page.off('request',observe)
      if(i===2)console.log('SCOPE_LOOKUPS',lookups)
    }
  }
  await page.close()
  for (const [name,id,field] of [['cases',cases[0],'caseNumber'],['leads',leads[0],'city'],['clients',clients[0],'city']]){
    const model=db[name.slice(0,-1)]
    let stamp=(await model.findUniqueOrThrow({where:{id}})).updatedAt.toISOString()
    const headers={Origin:origin,[name==='cases'?'X-LegalHub-Case-Write':'X-LegalHub-Entity-Write']:'versioned'}
    const patch=data=>context.request.patch(origin+'/api/'+name+'/'+id,{headers,data:{expectedUpdatedAt:stamp,...data}})
    for(let i=0;i<22;i++){
      const data={[field]:'value'+i}
      if(name==='cases')data.customFieldValues=Object.fromEntries(section.fields.map(f=>[f.id,'v'+i]))
      const count=queries(),start=performance.now()
      const response=await patch(data),body=await response.body()
      record(name+'-save',i,performance.now()-start,queries()-count,body.length,1)
      assert.equal(response.status(),200)
      const row=JSON.parse(body)
      assert.equal(row[field],data[field])
      stamp=row.updatedAt
      await response.dispose()
    }
    if(name==='cases'){
      const invalid=await patch({caseNumber:'invalid',customFieldValues:{[foreign.fields[0].id]:'no'}})
      assert.equal(invalid.status(),400)
      assert.equal((await model.findUniqueOrThrow({where:{id}})).updatedAt.toISOString(),stamp)
      assert.equal(await db.customFieldValue.count({where:{organizationId:org,recordId:id,value:'v21'}}),8)
      const contested=await Promise.all(['winnerA','winnerB'].map(caseNumber=>patch({caseNumber})))
      assert.deepEqual(contested.map(r=>r.status()).sort(),[200,409])
    }
  }
  assert.ok(queries()>100)
  for(const [label,items] of samples){
    const pct=(k,p)=>items.map(v=>v[k]).sort((a,b)=>a-b)[Math.ceil(items.length*p)-1]
    console.log('SPEED',label,JSON.stringify({p50:Math.round(pct('ms',.5)),p95:Math.round(pct('ms',.95)),sql:pct('sql',.5),bytes:pct('bytes',.5),api:pct('requests',.5)}))
  }
  timing.set(0)
}
