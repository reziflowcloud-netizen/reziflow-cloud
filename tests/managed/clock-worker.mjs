import {createInterface} from 'node:readline'
import {createServer} from 'node:http'
import {once} from 'node:events'
const lines=createInterface({input:process.stdin})[Symbol.asyncIterator]()
const config=(await lines.next()).value
process.env.MCP_SERVING_CONFIG=config
const {default:handle}=await import('../../serving/out/mcp/index.mjs')
let hits=0
const server=createServer((req,res)=>{
  hits++
  req.socket.encrypted=true
  req.headers.host='127.0.0.1:3443'
  handle(req,res)
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
for await(const line of lines){
  Date.now=()=>Number(line)
  const url='http://127.0.0.1:'+server.address().port+'/api/legalhub/'
  const before=hits
  const get=await fetch(url+'bridge',{redirect:'error'})
  await get.text()
  const post=await fetch(url+'mcp',{method:'POST',redirect:'error',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:'{}'})
  await post.text()
  console.log('CLOCK',get.status,post.status,hits-before)
}
process.exit(0)
