import { PrismaClient } from '@prisma/client'
import { targetUrls } from './app.mjs'

// Preserve the reader's existing strict current_fixture check. Clone only the
// empty schema from this job's disposable database before creating test users.
const {crm}=targetUrls()
const db=new PrismaClient({datasourceUrl:crm.replace('/current_fixture','/analytics_qa')})
try{
  const result=await db.$queryRaw`SELECT 1 WHERE current_database()='analytics_qa'
    AND current_user='synthetic' AND inet_server_addr()='127.0.0.1'::inet
    AND NOT EXISTS (SELECT FROM public."User")`
  if(!result.length) throw Error('EMPTY_QA_REQUIRED')
  await db.$executeRawUnsafe('CREATE DATABASE current_fixture TEMPLATE analytics_qa')
}finally{await db.$disconnect()}
