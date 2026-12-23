import type {PrismaClient} from '@prisma/client'
import {processDocumentCleanup} from './documentCleanup.ts'

// Dedicated worker identity, never the CRM or migration/owner client. No fallback.
export async function assertCleanupWorker(db:PrismaClient,expectedRole:string){
  if(!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(expectedRole))throw new Error('CLEANUP_WORKER_PROFILE_REQUIRED')
  await db.$transaction(async tx=>{
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '3000ms'")
    const [role]=await tx.$queryRaw<{name:string;session:string;privileged:boolean;memberships:number}[]>`
      SELECT current_user AS name,session_user AS session,
        (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit OR NOT rolcanlogin) AS privileged,
        (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships
      FROM pg_roles r WHERE rolname=current_user`
    if(!role||role.name!==expectedRole||role.session!==expectedRole||role.privileged||role.memberships)throw new Error('CLEANUP_WORKER_ROLE_REFUSED')
    const [rights]=await tx.$queryRaw<{extra:boolean}[]>`
      SELECT (
        has_schema_privilege(current_user,'public','CREATE') OR has_database_privilege(current_database(),'CREATE')
        OR EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN('r','p','v','m','f') AND c.relname<>'DocumentCleanupJob'
          AND (has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
        OR has_table_privilege(current_user,'public."DocumentCleanupJob"','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(current_user,'public."DocumentCleanupJob"','INSERT,REFERENCES')
        OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid='public."DocumentCleanupJob"'::regclass AND a.attnum>0 AND NOT a.attisdropped
          AND a.attname NOT IN('encryptedPayload','status','attempts','notBefore','leaseUntil','leaseToken','lastError','updatedAt')
          AND has_column_privilege(current_user,a.attrelid,a.attnum,'UPDATE'))
        OR EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='S' AND has_sequence_privilege(current_user,c.oid,'USAGE,SELECT,UPDATE'))
        OR EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prosecdef AND has_function_privilege(current_user,p.oid,'EXECUTE'))
      ) AS extra`
    if(!rights||rights.extra)throw new Error('CLEANUP_WORKER_ROLE_REFUSED')
  },{timeout:4000,maxWait:1000})
}
export async function runDocumentCleanupBatch(db:PrismaClient,expectedRole:string,execute?:Parameters<typeof processDocumentCleanup>[2]){
  await assertCleanupWorker(db,expectedRole)
  const now=new Date()
  const jobs=await db.documentCleanupJob.findMany({where:{attempts:{lt:10},OR:[{status:'pending',notBefore:{lte:now}},{status:'processing',leaseUntil:{lt:now}}]},select:{id:true},orderBy:{createdAt:'asc'},take:3})
  return processDocumentCleanup(db,jobs.map(x=>x.id),execute)
}
