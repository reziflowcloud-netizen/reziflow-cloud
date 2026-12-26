import pg from 'pg'

// Adapt only the parameterized SQL interface used by #93. No URL or ambient PG options.
export function store(pool){
  const adapter=client=>{
    const run=(parts,...args)=>client.query({
      text:parts.reduce((sql,part,i)=>sql+'$'+i+part),
      values:args,
      // #93 stores contract timestamps in UTC without a timezone.
      types:{getTypeParser:(oid,format)=>oid===1114 ? value=>new Date(value+'Z') : pg.types.getTypeParser(oid,format)}
    })
    return {
      $queryRaw: async(...a)=>(await run(...a)).rows,
      $executeRaw: async(...a)=>(await run(...a)).rowCount
    }
  }
  return {...adapter(pool),async $transaction(fn){
    const c=await pool.connect()
    try{
      await c.query('BEGIN')
      const result=await fn(adapter(c))
      await c.query('COMMIT')
      return result
    }catch(error){await c.query('ROLLBACK');throw error}
    finally{c.release()}
  }}
}

export function productionPool(env){
  if(!/^[a-z]{20}$/.test(env.SB_REF||'') ||
    !/^aws-\d+-eu-[a-z]+-\d+\.pooler\.supabase\.com$/.test(env.SB_HOST||'') ||
    !env.SB_PASSWORD || env.PGOPTIONS || env.PGSERVICE || env.PGHOSTADDR)throw Error('configuration')
  const pool=new pg.Pool({host:env.SB_HOST,port:6543,database:'postgres',
    user:'lh_sandbox_worker.'+env.SB_REF,password:env.SB_PASSWORD,
    ssl:{rejectUnauthorized:true},max:2,idleTimeoutMillis:5000,connectionTimeoutMillis:4000})
  pool.on('error',()=>console.error('sandbox_pool_unavailable'))
  return pool
}
