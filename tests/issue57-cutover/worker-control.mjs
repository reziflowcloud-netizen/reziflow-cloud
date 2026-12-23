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
