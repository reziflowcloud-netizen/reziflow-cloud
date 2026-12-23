// Keep assertion/provider objects (which can carry synthetic passwords or tokens)
// out of routine output, including failure paths. Owned logs stay private.
import {existsSync,readdirSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
try{
  if(readdirSync('.').some(name=>/^\.env(?:$|\.(?:local|development|production|test)(?:\.local)?$)/.test(name)))throw Error('UNEXPECTED_DOTENV_FILE_REFUSED')
  if(process.env.MCP_STRICT_TLS_FIXTURE){
    const ready=process.env.MCP_OWNED_JOB_READY_FILE
    if(!ready)throw Error('OWNED_JOB_HANDSHAKE_REQUIRED')
    const until=Date.now()+10000
    while(!existsSync(ready)&&Date.now()<until)await delay(25)
    if(!existsSync(ready))throw Error('OWNED_JOB_HANDSHAKE_TIMEOUT')
  }
  await import('./mcp-hosting.mjs')
}
catch(error){
  console.error(JSON.stringify({event:'ISOLATED_PILOT_REFUSED',errorClass:error?.constructor?.name,code:typeof error?.code==='string'?error.code:undefined,sqlstate:error?.meta?.code,site:String(error?.stack||'').split('\n').find(line=>line.includes('/tests/')||line.includes('\\tests\\'))?.replace(/file:\/\/\/.*\/tests\//,'tests/')}))
  process.exitCode=1
}
