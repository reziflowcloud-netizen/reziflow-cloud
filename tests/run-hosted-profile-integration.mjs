// Owned isolated transport; raw assertion/request objects never enter routine output.
import {existsSync,readdirSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
try{
  if(readdirSync('.').some(name=>/^\.env(?:$|\.(?:local|development|production|test)(?:\.local)?$)/.test(name)))throw Error('UNEXPECTED_DOTENV_FILE_REFUSED')
  const ready=process.env.MCP_OWNED_JOB_READY_FILE
  if(!ready||!process.env.MCP_HOSTED_TEST_ROOT)throw Error('OWNED_JOB_HANDSHAKE_REQUIRED')
  const until=Date.now()+10000
  while(!existsSync(ready)&&Date.now()<until)await delay(25)
  if(!existsSync(ready))throw Error('OWNED_JOB_HANDSHAKE_TIMEOUT')
  await import('./hosted-profile-integration.mjs')
}catch(error){
  console.error(JSON.stringify({event:'HOSTED_PROFILE_FIXTURE_REFUSED',errorClass:error?.constructor?.name,actualNumber:typeof error?.actual==='number'&&Number.isFinite(error.actual)?error.actual:undefined,expectedNumber:typeof error?.expected==='number'&&Number.isFinite(error.expected)?error.expected:undefined,code:typeof error?.code==='string'?error.code:undefined,sqlstate:error?.meta?.code,site:String(error?.stack||'').split('\n').find(line=>line.includes('/tests/')||line.includes('\\tests\\'))?.replace(/file:\/\/\/.*\/tests\//,'tests/')}))
  process.exitCode=1
}
