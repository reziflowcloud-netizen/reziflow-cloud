import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

export function renderLockedPrivateBootstrap(identity){
  if(typeof identity!=='string'||!/^[a-f0-9]{64}$/.test(identity))throw Error('VERIFIED_PRIVATE_DATABASE_IDENTITY_REQUIRED')
  const wrapper=readFileSync(new URL('./security/mcp-private-bootstrap-locked.sql',import.meta.url),'utf8')
  const profile=readFileSync(new URL('./security/mcp-private-store.sql',import.meta.url),'utf8')
  // A replacement STRING interprets $$ as $. Use a callback to preserve SQL bodies.
  const sql=wrapper.replace(":'expected_database_identity'","'"+identity+"'")
    .replace(/^\\set .*$/gm,'').replace('\\ir mcp-private-store.sql',()=>profile)
    .replaceAll(':"runtime_role"','"legalhub_mcp_runtime"').replaceAll(':"publisher_role"','"legalhub_analytics_publisher"')
  if(sql.includes('\\ir')||sql.includes('\\set')||sql.includes(':"')||!sql.includes('DO $$ BEGIN')||!sql.includes('END $guard$;'))throw Error('PRIVATE_BOOTSTRAP_RENDER_REFUSED')
  return sql
}
if(typeof process!=='undefined'&&process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))process.stdout.write(renderLockedPrivateBootstrap(process.argv[2]))
