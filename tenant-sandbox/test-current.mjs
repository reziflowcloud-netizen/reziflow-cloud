import assert from 'node:assert/strict'

// Application-level amounts in PLN, including offsetting card/journal deviations.
async function seedCases(db,{actor},foreign=false){
  const {organizationId,id}=actor
  const employee=await db.employee.create({data:{organizationId,userId:id,name:'PRIVATE_SENTINEL'}})
  const another=await db.employee.create({data:{organizationId,name:'PRIVATE_SENTINEL'}})
  const status=await db.caseStatus.create({data:{organizationId,name:'В работе'}})
  await db.caseStatus.create({data:{organizationId,name:'Архив'}})
  const client=await db.client.create({data:{organizationId,firstName:'PRIVATE_SENTINEL',lastName:'PRIVATE_SENTINEL'}})
  const add=async(employeeId,stage,totalValue,totalPaid,amount)=>{
    const row=await db.case.create({data:{organizationId,employeeId,assignedToId:id,clientId:client.id,
      status:stage,totalValue,totalPaid,notes:'PRIVATE_SENTINEL'}})
    await db.payment.create({data:{caseId:row.id,date:new Date('2026-11-10T09:00Z'),amount}})
    return row.id
  }
  const caseId=await add(employee.id,'В работе',foreign?9000:1000,600,500)
  if(!foreign)await add(another.id,'Архив',500,600,700)
  return {caseId,staff:'employee:'+employee.id,status:'status:'+status.id}
}

export async function checkCurrent({db,a,b,aClaude,bChat,call}){
  const one=await seedCases(db,a),two=await seedCases(db,b,true)
  const query=async (token,args,name='crm_query')=>{
    const result=await call(token,args,name)
    assert.ok(!result.isError&&result.structuredContent)
    assert.ok(!JSON.stringify(result).includes('PRIVATE_SENTINEL'))
    return result.structuredContent
  }
  const all=await query(aClaude,{domain:'cases',groupBy:'status'})
  assert.equal(all.total.count,2)
  assert.equal(all.total.paid,'1200.00')
  assert.equal(all.total.journalPaid,'1200.00')
  assert.equal(all.total.paidMismatchCases,2)
  assert.equal(all.total.debt,'400.00')
  assert.equal(all.total.overpayment,'100.00')
  assert.equal(all.groups.find(g=>g.key===one.status).count,1)
  const group=await query(aClaude,{domain:'cases',groupBy:'employee',status:one.status,staff:one.staff})
  assert.equal(group.total.count,1)
  assert.equal(group.groups[0].key,one.staff)
  const details=await query(aClaude,{selection:group.selection,group:one.staff},'crm_records')
  assert.equal(details.records.length,1)
  const [record]=details.records
  assert.equal(record.paidMismatch,true)
  assert.equal(record.paid,'600.00')
  assert.equal(record.journalPaid,'500.00')
  assert.equal(record.url,'https://app.legalhubcrm.com/cases/'+one.caseId)
  assert.equal((await call(bChat,{selection:group.selection},'crm_records')).isError,true)
  assert.equal((await call(bChat,{domain:'cases',staff:one.staff},'crm_query')).isError,true)
  const bOnly=await query(bChat,{domain:'cases',staff:two.staff})
  assert.equal(bOnly.total.count,1)
  assert.equal(bOnly.total.debt,'8400.00')
  const receipts=await query(aClaude,{domain:'cases',date:'payment',month:'2026-11'})
  assert.equal(receipts.total.receipts,'1200.00')
  await db.case.update({where:{id:one.caseId,organizationId:a.actor.organizationId},data:{totalPaid:800}})
  assert.equal((await call(aClaude,{selection:group.selection},'crm_records')).isError,true)
  const fresh=await query(aClaude,{domain:'cases'})
  assert.equal(fresh.total.debt,'200.00')
  assert.equal(fresh.total.overpayment,'100.00')
  assert.equal(fresh.total.paid,'1400.00')
  assert.equal(fresh.total.journalPaid,'1200.00')
  assert.equal((await query(bChat,{domain:'cases'})).total.debt,'8400.00')
  console.log('CURRENT_TENANT_PASS card journal debt overpayment status employee detail link stale fresh isolation')
}
