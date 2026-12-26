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
  async function request(res,dispatch){
    const ended=Promise.withResolvers(),idle=Promise.withResolvers()
    const finish=()=>{idle.resolve();ended.resolve()}
    res.once('finish',finish)
    res.once('close',finish)
    res.once('legalhub:mcp-get-ready',idle.resolve)
    try{
      await use(async()=>{
        if(res.destroyed||res.writableFinished)return finish()
        // Express dispatch may return before its asynchronous middleware.
        await dispatch(raw)
        await idle.promise
      })
      // A standalone GET stream can outlive every query. Keep HTTP alive
      // without retaining a session slot until the peer closes the stream.
      await ended.promise
    }finally{
      res.off('finish',finish)
      res.off('close',finish)
      res.off('legalhub:mcp-get-ready',idle.resolve)
    }
  }
  return {request}
}

// Wrap only the receipt acquisition. Never race a pending driver operation.
// The marker is set before protectedTransaction can run even its first SET.
export function receiptPool(raw,res){
  return {$transaction:async (fn,opts)=>{
    const deadline=performance.now()+2500
    let entered=false
    const begin=tx=>{
      entered=true
      return fn(tx)
    }
    for(let i=0;;i++){
      try{return await raw.$transaction(begin,opts)}
      catch(error){
        if(entered||res.destroyed||i>=5||(error?.errorCode??error?.code)!=='P2037')throw error
        const base=Math.min(100*2**i,500)
        const delay=base+Math.floor(Math.random()*base)
        if(performance.now()+delay+opts.maxWait>deadline)throw error
        await new Promise(resolve=>setTimeout(resolve,delay))
        if(res.destroyed||performance.now()+opts.maxWait>deadline)throw error
      }
    }
  }}
}
