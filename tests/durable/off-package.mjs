import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
assert(!process.env.MCP_ENABLED && !process.env.MCP_SERVING_CONFIG && !process.env.DATABASE_URL)
const {default:handler}=await import(pathToFileURL(resolve(process.argv[2],'.vercel/output/functions/mcp.func/index.mjs')))
const server=createServer(handler)
server.listen(0,'127.0.0.1')
try {
  await once(server,'listening')
  for(const [method,path] of [['GET','mcp'],['POST','mcp'],['GET','bridge'],['GET','oauth/authorize'],['POST','oauth/token']]){
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/legalhub/'+path,{method,redirect:'manual',signal:AbortSignal.timeout(3000)})
    assert.equal(response.status,404)
    assert.equal(await response.text(),'')
    assert(!response.headers.has('set-cookie') && !response.headers.has('location'))
  }
  console.log('OFF_HTTP_PASS 5/5')
} finally {server.close()}
