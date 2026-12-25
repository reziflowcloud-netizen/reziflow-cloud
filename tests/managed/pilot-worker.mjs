import {createInterface} from 'node:readline'
import {createServer} from 'node:https'
import {once} from 'node:events'
import {launch} from '../../serving/entry-routes.mjs'
const lines=createInterface({input:process.stdin})[Symbol.asyncIterator]()
try{
  const {endpoint,tls,port,config}=JSON.parse((await lines.next()).value)
  if(process.getuid()!==65534||new URL(config.privateUrl).hostname!=='127.0.0.1')throw Error()
  process.env.MCP_SERVING_CONFIG=JSON.stringify(config)
  const {default:handle}=await import('../../serving/out/mcp/index.mjs')
  const entry=launch('mcp',handle)
  const server=createServer({...endpoint,ca:tls.ca,requestCert:true,rejectUnauthorized:true},(req,res)=>{
    if(req.socket.getPeerCertificate().subject.CN!=='proxy'){res.writeHead(403);return res.end()}
    res.setHeader('X-Synthetic-Next',String(process.pid))
    return entry(req,res)
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  console.log('READY '+process.pid)
  const now=Date.now
  for await(const line of lines){
    const command=JSON.parse(line)
    if(command.op==='stop')break
    if(command.op!=='advance')throw Error()
    Date.now=()=>now()+command.days*86400000
    console.log('DONE')
  }
  server.closeAllConnections()
  process.exit(0)
}catch{console.log('WORKER_REFUSED');process.exit(1)}
