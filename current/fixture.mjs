import {randomUUID,randomBytes} from 'node:crypto'
import {assertFixture} from './engine.mjs'

export async function seed(db){
  await assertFixture(db)
  const fake='PRIVATE_SENTINEL'
  const dt=t=>new Date(t+'Z')
  const createOrg=async()=>db.organization.create({data:{name:'Synthetic',slug:randomUUID(),
    settings:{staffScopeFilterEnabled:true}},select:{id:true}})
  const user=organizationId=>db.user.create({data:{organizationId,name:fake,email:randomUUID()+'@example.invalid',
    password:randomBytes(32).toString('hex'),role:'admin'},select:{id:true,organizationId:true,sessionVersion:true}})
  const principal=await user((await createOrg()).id),other=await user((await createOrg()).id)
  const organizationId=principal.organizationId
  const another=await user(organizationId)
  const worker=actor=>db.employee.create({data:{organizationId:actor.organizationId,userId:actor.id,name:fake},
    select:{id:true,userId:true}})
  const first=await worker(principal),second=await worker(another),foreignEmployee=await worker(other)
  const service=(org,name)=>db.service.create({data:{organizationId:org,name},select:{id:true}})
  const job=await service(organizationId,'Zezwolenie na pracę')
  const custom=await service(organizationId,fake)
  const foreignService=await service(other.organizationId,'Pobyt czasowy')
  const status=name=>db.caseStatus.create({data:{organizationId,name},select:{id:true}})
  const progress=await status('В работе'),closed=await status('Архив'),ownStatus=await status(fake)
  await db.leadStatus.create({data:{organizationId,name:'Новый'}})
  const client=org=>db.client.create({data:{organizationId:org,firstName:fake,lastName:fake,passportNumber:fake},select:{id:true}})
  const clients=await Promise.all([client(organizationId),client(organizationId),client(organizationId)])
  const foreignClient=await client(other.organizationId)
  const add=async(clientId,totalValue,totalPaid,attrs)=>db.case.create({data:{
    organizationId,clientId,totalValue,totalPaid,createdAt:dt('2026-11-03T10:00:00'),
    cabinetLogin:fake,cabinetPassword:fake,notes:fake,contractValue:totalValue,...attrs},select:{id:true}})
  const cases=[
    await add(clients[0].id,1000,600,{employeeId:first.id,assignedToId:another.id,status:'W toku',
      serviceId:job.id,contractValue:1200,contractSigned:true,documentsReady:true,legalStayDeadline:dt('2026-11-30T12:00:00')}),
    await add(clients[0].id,500,600,{assignedToId:principal.id,status:'В работе',serviceId:job.id,contractSigned:true}),
    await add(clients[1].id,800,100,{employeeId:second.id,assignedToId:another.id,status:'Архів',serviceId:custom.id}),
    await add(clients[2].id,0,0,{status:fake,createdAt:dt('2026-09-10T12:00:00')}),
  ]
  const foreign=await add(foreignClient.id,99000,90000,{organizationId:other.organizationId,serviceId:foreignService.id})
  const pay=(c,amount,date)=>db.payment.create({data:{caseId:c.id,amount,date:dt(date),note:fake},select:{id:true}})
  await pay(cases[0],100,'2026-10-31T22:59:59.999')
  const payment=await pay(cases[0],300,'2026-10-31T23:00:00')
  await pay(cases[0],200,'2026-11-14T16:00:00')
  await pay(cases[1],100,'2026-11-30T22:59:59.999')
  await pay(cases[1],500,'2026-11-30T23:00:00')
  await pay(cases[2],100,'2026-11-03T12:00:00')
  await pay(foreign,90000,'2026-11-10T12:00:00')
  await db.caseDocument.create({data:{caseId:cases[0].id,name:fake,url:'https://example.invalid/'+fake}})
  await db.document.create({data:{caseId:cases[2].id,name:fake}})
  const leads=[]
  for(const [i,source] of ['facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown',fake].entries()){
    leads.push(await db.lead.create({data:{organizationId,source,fullName:fake,notes:fake,
      employeeId:i===0?first.id:null,assignedToId:principal.id,createdAt:dt('2020-02-01T10:00:00'),
      ...(i<3&&{convertedClientId:clients[i].id,convertedAt:dt('2020-02-05T10:00:00')})},select:{id:true}}))
  }
  await db.lead.create({data:{organizationId:other.organizationId,source:'manual',convertedClientId:foreignClient.id,
    convertedAt:dt('2020-02-05T10:00:00')}})
  await db.task.createMany({data:[
    {organizationId,title:fake,dueDate:dt('2020-02-05T10:00:00'),assignedToId:principal.id},
    {organizationId,title:fake,dueDate:dt('2020-02-05T10:00:00'),status:'done',assignedToId:principal.id},
    {organizationId,title:fake},
    {organizationId:other.organizationId,title:fake,dueDate:dt('2020-02-05T10:00:00')},
  ]})
  return {principal,other,first,second,cases,payment,clients,leads,job,custom,progress,closed,ownStatus,
    foreign,foreignClient,foreignEmployee,foreignService}
}
