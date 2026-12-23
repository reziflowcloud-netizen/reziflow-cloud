// Read-only tool identity comparison. Never prints paths or environment values.
import {spawnSync} from 'node:child_process'
import {dirname,resolve} from 'node:path'
import {realpathSync} from 'node:fs'
try{
 const run=spawnSync('pwsh.exe',['-NoProfile','-Command','(Get-Command node.exe -ErrorAction Stop).Source'],{encoding:'utf8',timeout:10000,windowsHide:true})
 if(run.status!==0)throw Error('LOOKUP_REFUSED')
 const selected=run.stdout.trim(),fold=x=>resolve(x).toLowerCase()
 process.stdout.write(JSON.stringify({event:'CUTOVER_NODE_TOOL_METADATA',lexicalDirEqual:fold(dirname(selected))===fold(dirname(process.execPath)),realExeEqual:fold(realpathSync(selected))===fold(realpathSync(process.execPath)),realDirEqual:fold(realpathSync(dirname(selected)))===fold(realpathSync(dirname(process.execPath)))})+'\n')
}catch{process.stdout.write('{"event":"CUTOVER_NODE_TOOL_METADATA","status":"UNKNOWN"}\n')}
