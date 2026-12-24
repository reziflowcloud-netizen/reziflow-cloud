// CI child. No browser secret and no private ledger credential.
import {createServer} from 'node:https'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {launch} from '../../serving/entry-routes.mjs'

let lastApproval,observed=0
const now=Date.now
process.on('message',async message=>{
  try{
    if(message.op==='advance'){
      Date.now=()=>now()+message.days*86400000
    }else if(message.op==='challenge'){
      assert.ok(lastApproval&&observed>=2)
      const replay=await fetch('https://localhost:3446/session',{method:'POST',body:lastApproval,
        signal:AbortSignal.timeout(3000),redirect:'error'})
      assert.equal(replay.status,403)
      await replay.text()
    }else{
      const {input,endpoint,url}=message
      assert.deepEqual(Object.keys(message).sort(),['endpoint','input','url'])
      assert.deepEqual(Object.keys(input).sort(),['config','peer','session','signing'])
      assert.equal(new URL(url).username,'legalhub_testrezidents_identity')
      assert.equal(new URL(url).hostname,'localhost')
      for(const field of ['JWT_SECRET','DATABASE_URL','DIRECT_URL','BRIDGE_CONFIG','MCP_SERVING_CONFIG']){
        assert.equal(process.env[field],undefined)
      }
      process.env.AUTHORITY_DATABASE_URL=url
      process.env.AUTHORITY_CONFIG=JSON.stringify(input)
      process.env.MCP_AUTHORITY_ENABLED='true'
      const {default:handle}=await import('../../serving/out/authority/index.mjs')
      const entry=launch('authority',handle)
      const server=createServer(endpoint,(req,res)=>{
        if(req.headers.cookie||req.headers.authorization||req.headers.origin)process.exit(2)
        // Inspect only the successful CRM handoff in memory. Never print or forward it.
        if(req.url==='/session'){
          let packet=''
          req.on('data',part=>{packet+=part})
          res.on('finish',()=>{
            if(res.statusCode!==200)return
            const [body]=JSON.parse(packet)
            const claim=JSON.parse(body)
            assert.deepEqual(Object.keys(claim).sort(),['actor','audience','binding','client','nonce','organization','phase','scope','time','version'])
            assert.equal(claim.audience,input.config.authorityOrigin+'/session')
            assert.equal(claim.actor,input.config.pin.id)
            assert.equal(claim.organization,input.config.pin.organizationId)
            observed++
            if(claim.phase==='approve')lastApproval=packet
          })
        }
        entry(req,res)
      })
      server.listen(3446,'127.0.0.1')
      await once(server,'listening')
    }
    process.send('ready')
  }catch{process.send('refused')}
})
