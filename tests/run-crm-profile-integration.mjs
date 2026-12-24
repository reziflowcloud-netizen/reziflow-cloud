import {existsSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
try {
 const ready=process.env.MCP_OWNED_JOB_READY_FILE
 if(!ready||!process.env.MCP_CRM_PROFILE_TEST_ROOT)throw Error('OWNED_CRM_PROFILE_JOB_REQUIRED')
 const end=Date.now()+10000
 while(!existsSync(ready)&&Date.now()<end)await delay(20)
 if(!existsSync(ready))throw Error('OWNED_CRM_PROFILE_JOB_TIMEOUT')
 await import('./crm-profile-integration.mjs')
} catch(error) {
 console.error(JSON.stringify({event:'CRM_PROFILE_SYNTHETIC_REFUSED',errorClass:error?.constructor?.name,
  code:typeof error?.code==='string'&&/^[A-Z_0-9]{1,60}$/.test(error.code)?error.code:undefined,
  site:String(error?.stack||'').split('\n').find(x=>x.includes('/tests/')||x.includes('\\tests\\'))?.replace(/file:\/\/\/.*\/tests\//,'tests/')}))
 process.exitCode=1
}
