import {createServer} from 'node:https'
import {createPrivateKey} from 'node:crypto'
import {seal} from '../../serving/protocol.mjs'
import handle from '../../serving/out/crm/index.mjs'

let mode='ok',last
process.on('message',message=>{
  if(message.op==='stop')return process.exit(0)
  if(message.op==='advance'){const now=Date.now;Date.now=()=>now()+message.days*86400000;process.send('ready');return}
  if(message.mode){mode=message.mode;process.send('ready');return}
  const {input,endpoint,url,secret}=message
  process.env.AUTHORITY_DATABASE_URL=url
  process.env.AUTHORITY_CONFIG=JSON.stringify(input)
  process.env.JWT_SECRET=secret
  process.env.MCP_AUTHORITY_ENABLED='true'
  const server=createServer(endpoint,(req,res)=>{
    if(req.url==='/decision'){
      const end=res.end.bind(res)
      res.end=data=>{
        if(res.statusCode===200){
          process.send('decision')
          if(mode==='expired')return end(seal({...JSON.parse(JSON.parse(data)[0]),time:Date.now()-20000},createPrivateKey(input.signing)))
          if(mode==='replay')return end(last)
          last=data
        }
        return end(data)
      }
    }
    handle(req,res)
  })
  server.listen(3444,'127.0.0.1',()=>process.send('ready'))
})
