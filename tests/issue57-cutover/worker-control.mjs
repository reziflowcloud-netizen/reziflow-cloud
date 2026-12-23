// Observe a child failure immediately, including before its delivery IPC event.
export async function awaitWorkerGate(started,result,timeoutMs=15000){
 let timer
 try{
  return await Promise.race([
   started,
   result.then(()=>{throw Error('WORKER_FINISHED_BEFORE_GATE')}),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('WORKER_NOT_STARTED')),timeoutMs)})
  ])
 }finally{clearTimeout(timer)}
}

export function isOutboxNoAclRefusal(error){
 if(error?.meta?.code==='42501')return true
 if(error?.code==='P1010'&&error?.meta?.modelName==='DocumentCleanupJob')return true
 // Prisma 5.22 can wrap the native permission SQLSTATE without .code/.meta.
 // Match only the observed driver structure and exact target, independently
 // of the server's localized text; arbitrary UnknownRequest errors refuse.
 return error?.name==='PrismaClientUnknownRequestError'&&typeof error.message==='string'&&/\bDocumentCleanupJob\b/.test(error.message)&&/\bcode:\s*"42501"/.test(error.message)
}
