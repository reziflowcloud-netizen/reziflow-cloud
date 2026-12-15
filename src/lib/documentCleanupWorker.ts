import type {PrismaClient} from '@prisma/client'
import {processDocumentCleanup} from './documentCleanup.ts'

// Dedicated worker identity, never the CRM or migration/owner client. No fallback.
export async function assertCleanupWorker(db:PrismaClient,expectedRole:string){
  if(!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(expectedRole))throw new Error('CLEANUP_WORKER_PROFILE_REQUIRED')
  const [role]=await db.$queryRaw<{name:string;session:string;privileged:boolean;memberships:number;crm:boolean;insert:boolean;remove:boolean}[]>`
    SELECT current_user AS name,session_user AS session,
      (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) AS privileged,
      (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships,
      has_table_privilege(current_user,'public."Case"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS crm,
      has_table_privilege(current_user,'public."DocumentCleanupJob"','INSERT') AS insert,
      has_table_privilege(current_user,'public."DocumentCleanupJob"','DELETE,TRUNCATE') AS remove
    FROM pg_roles r WHERE rolname=current_user`
  if(!role||role.name!==expectedRole||role.session!==expectedRole||role.privileged||role.memberships||role.crm||role.insert||role.remove)throw new Error('CLEANUP_WORKER_ROLE_REFUSED')
}
export async function runDocumentCleanupBatch(db:PrismaClient,expectedRole:string,execute?:Parameters<typeof processDocumentCleanup>[2]){
  await assertCleanupWorker(db,expectedRole)
  const now=new Date()
  const jobs=await db.documentCleanupJob.findMany({where:{attempts:{lt:10},OR:[{status:'pending',notBefore:{lte:now}},{status:'processing',leaseUntil:{lt:now}}]},select:{id:true},orderBy:{createdAt:'asc'},take:3})
  return processDocumentCleanup(db,jobs.map(x=>x.id),execute)
}
