import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,writeFileSync,readFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import assert from 'node:assert/strict'
if(process.env.VERCEL||process.env.DATABASE_URL||process.env.PGHOST||process.env.DIRECT_URL)throw Error('Use an empty local environment')
const dir=mkdtempSync(join(tmpdir(),'lh-current-'))
const db=join(dir,'pg'), pw=join(dir,'pw'),password=randomBytes(32).toString('hex')
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=String(socket.address().port)
socket.close()
const env={...process.env,PGHOST:'127.0.0.1',PGPORT:port,PGUSER:'synthetic',PGPASSWORD:password,PGDATABASE:'postgres',PGCONNECT_TIMEOUT:'4'}
const run=(bin,args,input)=>{try{return execFileSync(bin,args,{env,input,stdio:bin==='pg_ctl'?'ignore':['pipe','pipe','pipe'],timeout:300000,encoding:'utf8'})}
catch(e){console.error(String(e.stderr).split('\n').map(l=>l.match(/(?:CURRENT_[A-Z_]+|[\w]+Error|P\d{4}|ERR_[A-Z_]+|\d{3} !== \d{3}|current[\\/][\w-]+\.mjs:\d+)/)?.[0]).filter(Boolean).slice(-10));throw Error(bin+' failed '+[e.status,e.code,e.signal].filter(Boolean).join(' '))}}
const sql=(database,input)=>run('psql',['-X','-v','ON_ERROR_STOP=1','-d',database],input)
writeFileSync(pw,password,{mode:0o600})
try{run('initdb',['-D',db,'-U','synthetic','--pwfile='+pw,'--auth=scram-sha-256','--no-sync','--no-locale','-E','UTF8'])}finally{unlinkSync(pw)}
run('pg_ctl',['-D',db,'-l',join(dir,'startup.log'),'-o',(process.platform==='win32'?'':'-k '+dir+' ')+'-h 127.0.0.1 -p '+port+' -c log_min_error_statement=panic','-w','start'])
try{
  assert.equal(sql('postgres',"SELECT current_user='synthetic' AND inet_server_addr()='127.0.0.1'::inet;").trim().split(/\s+/).includes('t'),true)
  sql('postgres','CREATE DATABASE current_fixture; CREATE DATABASE detail_private;')
  const url=name=>'postgresql://synthetic:'+password+'@127.0.0.1:'+port+'/'+name
  env.DATABASE_URL=url('current_fixture')
  run(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'])
  const ddl=readFileSync('scripts/security/mcp-private-store.sql','utf8').split(/\r?\n/)
    .filter(s=>/^CREATE (SCHEMA mcp_private;|TABLE mcp_private\.|INDEX connection_owner)/.test(s))
    .join('\n').replace("'analytics_catalog','analytics_summary'","'crm_help','crm_query','crm_records'")
  sql('detail_private',ddl)
  const privatePassword=randomBytes(32).toString('hex')
  sql('detail_private',`CREATE ROLE detail_runtime LOGIN PASSWORD '${privatePassword}';
    GRANT USAGE ON SCHEMA mcp_private TO detail_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON mcp_private."Artifact",mcp_private."Quota" TO detail_runtime;
    GRANT SELECT, INSERT, UPDATE ON mcp_private."Connection" TO detail_runtime;
    GRANT SELECT ON mcp_private."Organization" TO detail_runtime;
    GRANT INSERT ON mcp_private."Journal",mcp_private."ControlAudit" TO detail_runtime;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA mcp_private TO detail_runtime;`)
  sql('current_fixture','REVOKE CONNECT ON DATABASE current_fixture FROM PUBLIC;')
  env.DETAIL_TEST_URL=url('detail_private')
  env.DETAIL_RUNTIME_URL='postgresql://detail_runtime:'+privatePassword+'@127.0.0.1:'+port+'/detail_private'
  delete env.PGPASSWORD
  for(const name of ['engine-test','e2e','https-test']){
    console.log('RUN',name)
    const result=run(process.execPath,['--experimental-strip-types','current/'+name+'.mjs'])
    console.log(result.split('\n').filter(l=>/^CURRENT_[A-Z0-9_]+_PASS$/.test(l)).join('\n'))
  }
}finally{run('pg_ctl',['-D',db,'-m','fast','-t','240','-w','stop']);console.log('CURRENT_STOPPED')}
