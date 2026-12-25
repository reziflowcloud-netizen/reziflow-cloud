// Isolated MCP application. Only a private store URL and a dedicated test issuer.
// No CRM database credentials, production keys, external sockets or remote LLM.
import {PrismaClient} from '@prisma/client'
import {generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {gateway} from './gateway.mjs'
import {AnalyticsError} from '../src/lib/analytics/policy.ts'
if(!process.send||process.env.VERCEL||process.env.DATABASE_URL||process.env.DIRECT_URL||
  process.env.DETAIL_MODE!=='isolated-current'||!/^postgresql:\/\/detail_runtime:[a-f0-9]{64}@127\.0\.0\.1:\d+\/detail_private$/.test(process.env.DETAIL_RUNTIME_URL??''))throw Error('OFF')
const db=new PrismaClient({datasourceUrl:process.env.DETAIL_RUNTIME_URL})
const pending=new Map()
function read(actor,cmd){
  return new Promise((resolve,reject)=>{
    const id=randomUUID()
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('TIMEOUT'))},6000)
    pending.set(id,m=>{
      clearTimeout(timer)
      if(m.error)reject(new AnalyticsError(m.error==='STALE_SELECTION'?409:403,m.error))
      else resolve(m.value)
    })
    process.send({id,actor,cmd})
  })
}
process.on('message',m=>{pending.get(m.id)?.(m);pending.delete(m.id)})
let app
const server=createServer((req,res)=>app(req,res))
server.listen(0,'127.0.0.1')
await once(server,'listening')
const issuer='http://127.0.0.1:'+server.address().port
const clients=['a','b'].map(n=>({client_id:'current-fixture-'+n,redirect_uris:['http://127.0.0.1:39771/'+n],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const key=()=>randomBytes(32).toString('base64')
const jwk=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
;({app}=gateway({enabled:true,issuer,db,storeKey:key(),clients,cookieKeys:[key(),key()],jwks:{keys:[jwk]},read}))
process.on('disconnect',()=>{server.closeAllConnections();server.close();void db.$disconnect()})
process.send({issuer,clients})
