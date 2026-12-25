import {readFileSync} from 'node:fs'
const input=JSON.parse(readFileSync(0,'utf8'))
const action=process.argv[2]
const {start}=action==='default'?await import('../../serving/unprovisioned/mcp/index.mjs'):await import('../../serving/out/mcp/index.mjs')
switch(action){
  case 'missing':delete input.proof;break
  case 'tamper':input.proof.custody.signature='invalid';break
  case 'foreign':input.config.pin.organizationId='other';break
  case 'role':input.attestation.privateRole='other';break
  case 'injected':process.env.EXTRA_ACCESS='true';break
  case 'credentials':input.encryption=Buffer.alloc(32).toString('base64');break
  case 'live':process.env.VERCEL='1';break
  case 'version':input.versions.encryption='different-version';break
  case 'client':input.config.clients.reverse();break
  case 'demo':process.env.SHARED_DEMO_BINDING=input.config.pin.organizationId+':'+input.config.pin.id;break
  case 'strict':delete input.config.pilot;delete input.policy;delete input.proof;break
}
let app
try{
  app=start(input)
  if(action==='strict')await app.store.enabled(input.config.pin.organizationId)
  else if(await app.preflight()!==true)throw Error()
}catch{process.exitCode=2}
finally{await app?.raw?.$disconnect()}
