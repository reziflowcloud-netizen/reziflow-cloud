import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { Prisma, PrismaClient } from '@prisma/client'

const target=new URL(process.env.PRISMA_TLS_QA_URL||'about:blank')
const plain=new URL(process.env.PRISMA_NO_TLS_QA_URL||'about:blank')
assert.equal(plain.hostname,'127.0.0.1');assert.ok(plain.port&&plain.port!=='5432');assert.equal(plain.pathname,'/tls_qa');assert.equal(plain.search+plain.hash,'')
assert.equal(target.hostname,'localhost');assert.ok(target.port&&target.port!=='5432');assert.equal(target.pathname,'/tls_qa');assert.equal(target.search+target.hash,'')
assert.equal(Prisma.prismaVersion.client,'5.22.0')
function client({host='localhost',ca='ca.crt',mode='require',accept='strict'}={}){
  const url=new URL(target);url.hostname=host
  for(const [key,value] of Object.entries({sslmode:mode,sslaccept:accept,sslcert:resolve('.qa/tls',ca),connect_timeout:'3',pool_timeout:'3',connection_limit:'2'}))url.searchParams.set(key,value)
  return new PrismaClient({datasourceUrl:url.href})
}
test('Prisma 5.22 Rust engine TLS: trusted CA, bad CA and hostname mismatch',async()=>{
  const good=client()
  try{
    for(let i=0;i<2;i++){
      await good.$connect()
      const [row]=await good.$queryRaw`SELECT ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()`
      assert.equal(row.ssl,true);assert.match(row.version,/TLSv1\.[23]/)
      assert.equal(await good.$transaction(async tx=>(await tx.$queryRaw`SELECT 42 AS n`)[0].n),42)
      await Promise.all(Array.from({length:6},()=>good.$queryRaw`SELECT 1 AS n`))
      await good.$disconnect() // cold reconnect plus warm pooled calls
    }
  }finally{await good.$disconnect()}
  for(const options of [{ca:'wrong-ca.crt'},{host:'127.0.0.1'}]){
    const bad=client(options)
    try{await assert.rejects(bad.$connect(),error=>error.errorCode==='P1011'||error.code==='P1011')}
    finally{await bad.$disconnect()}
  }
  plain.searchParams.set('sslmode','require');plain.searchParams.set('sslaccept','strict');plain.searchParams.set('connect_timeout','3')
  const noTls=new PrismaClient({datasourceUrl:plain.href})
  try{await assert.rejects(noTls.$connect(),error=>['P1011','P1017'].includes(error.errorCode))}finally{await noTls.$disconnect()}
  // Compatibility control demonstrates why encryption alone is insufficient.
  const permissive=client({ca:'wrong-ca.crt',host:'127.0.0.1',accept:'accept_invalid_certs'})
  try{await permissive.$connect();assert.equal((await permissive.$queryRaw`SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()`)[0].ssl,true)}finally{await permissive.$disconnect()}
  console.log('PRISMA_TLS_PASS runtime=5.22.0 strict_CA=pass wrong_CA=denied hostname_mismatch=denied reconnect=pass transaction=pass concurrency=pass; no Production')
})
