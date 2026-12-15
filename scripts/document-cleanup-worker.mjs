import {PrismaClient} from '@prisma/client'
import {runDocumentCleanupBatch} from '../src/lib/documentCleanupWorker.ts'
let db
try{
  if(process.env.DEBUG||process.env.RUST_LOG||process.env.PRISMA_QUERY_ENGINE_LOG_LEVEL)throw Error('verbose logging')
  if(process.env.DOCUMENT_CLEANUP_WORKER_ENABLED!=='true')throw Error('disabled')
  const raw=process.env.DOCUMENT_CLEANUP_WORKER_DATABASE_URL,role=process.env.DOCUMENT_CLEANUP_WORKER_ROLE
  if(!raw||!role||!process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY)throw Error('unconfigured')
  const url=new URL(raw),local=url.hostname==='127.0.0.1'&&url.port!=='5432'&&url.pathname==='/deletion_qa'&&process.env.NODE_ENV==='test'
  if(!['postgresql:','postgres:'].includes(url.protocol)||(!local&&(url.searchParams.get('sslmode')!=='require'||url.searchParams.get('sslaccept')!=='strict'||!url.searchParams.get('sslcert'))))throw Error('transport')
  for(const [key,value] of Object.entries({connection_limit:'1',connect_timeout:'3',pool_timeout:'1',socket_timeout:'3'}))url.searchParams.set(key,value)
  db=new PrismaClient({datasourceUrl:url.href,log:[]})
  const result=await runDocumentCleanupBatch(db,role)
  console.log(JSON.stringify({event:'document_cleanup_batch',...result}))
}catch{console.error('DOCUMENT_CLEANUP_WORKER_REFUSED_OR_UNAVAILABLE');process.exitCode=1}finally{await db?.$disconnect()}
