// Ordinary session origin. Separate unprivileged process without either DB URL.
import {createInterface} from 'node:readline'
import {createServer} from 'node:https'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {launch} from '../../serving/entry-routes.mjs'
const lines=createInterface({input:process.stdin})[Symbol.asyncIterator]()
try{
  assert.equal(process.getuid(),65534)
  const {input,secret,endpoint}=JSON.parse((await lines.next()).value)
  assert.deepEqual(Object.keys(input).sort(),['authority','config','currentManagement','signing'])
  for(const field of ['AUTHORITY_DATABASE_URL','AUTHORITY_CONFIG','DATABASE_URL','DIRECT_URL','MCP_SERVING_CONFIG']){
    assert.equal(process.env[field],undefined)
  }
  process.env.MCP_BRIDGE_ENABLED='true'
  process.env.BRIDGE_CONFIG=JSON.stringify(input)
  process.env.JWT_SECRET=secret
  const {default:handle,crmHandler}=await import('../../serving/out/crm/index.mjs')
  const {currentManagement,...off}=input
  assert.equal(currentManagement,true)
  let code
  await crmHandler(null,off)({method:'GET',url:'/bridge?status=1',
    headers:{host:new URL(input.config.crmOrigin).host},socket:{encrypted:true},
    async *[Symbol.asyncIterator](){}},{setHeader(){},writeHead(s){code=s},end(){}})
  assert.equal(code,404)
  const server=createServer(endpoint,launch('crm',handle))
  server.listen(3444,'127.0.0.1')
  await once(server,'listening')
  console.log('READY '+process.pid)
  for await(const line of lines){
    assert.equal(line,'stop')
    break
  }
  server.closeAllConnections()
  process.exit(0)
}catch{process.exit(2)}
