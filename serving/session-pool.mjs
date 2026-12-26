// A session pooler keeps a real backend as long as Prisma stays connected.
// Share the existing one-connection driver during a burst, then await disconnect.
// Prisma reconnects the same client lazily on the next transaction.
export function sessionPool(client){
  let active=0,draining
  async function use(fn){
    while(draining)await draining
    active++
    try{return await fn()}
    finally{
      if(--active===0){
        draining=Promise.resolve().then(()=>client.$disconnect()).finally(()=>{draining=undefined})
        await draining
      }
    }
  }
  // Also retain any transaction in flight when an HTTP peer disconnects.
  const raw=Object.freeze({$transaction:(...args)=>use(()=>client.$transaction(...args))})
  function request(res,dispatch){
    return use(async()=>{
      if(res.destroyed||res.writableFinished)return
      // Express dispatch may return before its asynchronous middleware.
      let finish
      const done=new Promise(resolve=>{finish=resolve})
      res.once('finish',finish)
      res.once('close',finish)
      try{
        await dispatch(raw)
        await done
      }finally{
        res.off('finish',finish)
        res.off('close',finish)
      }
    })
  }
  return {request}
}
