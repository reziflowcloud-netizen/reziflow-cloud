// Fresh process around exact #66 worker service; provider execution is a local stub.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {sourceLoader,verifyArtifact,ATOMIC66,childPath,regular} from './artifact.mjs'
let db,phase='CONFIG'
try{
 assert.equal(process.env.ISSUE57_CUTOVER_CHILD,'owned-local-synthetic-only')
 const chunks=[];let size=0;for await(const c of process.stdin){size+=c.length;assert.ok(size<32768);chunks.push(c)}
 const c=JSON.parse(Buffer.concat(chunks).toString('utf8')),u=new URL(c.workerUrl)
 assert.equal(u.hostname,'127.0.0.1');assert.notEqual(u.port,'5432');assert.ok(u.port);assert.match(u.pathname,/^\/legalhub_runner_synthetic_[a-z0-9_]+$/)
 assert.equal(u.username,c.workerRole);assert.match(c.workerRole,/^transition_worker_qa$/);assert.ok(['deliver','gate','fail','wrong-key','missing-key'].includes(c.mode))
 regular(c.privateRoot);regular(join(c.privateRoot,'CUTOVER_OWNED.txt'));assert.equal(readFileSync(join(c.privateRoot,'CUTOVER_OWNED.txt'),'utf8'),c.nonce)
 childPath(c.privateRoot,c.artifactRoot);childPath(c.privateRoot,c.keyBackup);regular(c.keyBackup)
 phase='ARTIFACT';verifyArtifact(c.artifactRoot,ATOMIC66);assert.match(c.expectedBinding||'',/^[a-f0-9]{64}$/)
 phase='DEPENDENCIES'
 const require=createRequire(resolve(c.depRoot,'package.json')),{PrismaClient,Prisma}=require('@prisma/client'),ts=require('typescript');assert.equal(Prisma.prismaVersion.client,'5.22.0')
 db=new PrismaClient({datasourceUrl:c.workerUrl,log:[]});phase='IDENTITY'
 // Owner attests system-identifier/database binding and owned data-directory.
 // The least-privilege worker matches that session through readable identity;
 // it never receives an extra grant to superuser-only pg_control_system().
 assert.equal(c.attestation?.physicalBinding,c.expectedBinding)
 const [actual]=await db.$queryRaw`SELECT current_database() AS database,d.oid::text AS oid,inet_server_port() AS port,extract(epoch from pg_postmaster_start_time())::text AS started FROM pg_database d WHERE d.datname=current_database()`
 assert.equal(actual.database,u.pathname.slice(1));assert.equal(actual.port,Number(u.port))
 assert.deepEqual(actual,{database:c.attestation.database,oid:c.attestation.oid,port:c.attestation.port,started:c.attestation.started})
 const {load}=sourceLoader(c.artifactRoot,db,null,require,ts)
 phase='WORKER_GUARD';await load('src/lib/documentCleanupWorker').assertCleanupWorker(db,c.workerRole)
 phase='KEY_RECOVERY'
 const vault=spawnSync('pwsh.exe',['-NoProfile','-File',fileURLToPath(new URL('./synthetic-key-vault.ps1',import.meta.url)),'-Mode','Read','-Root',c.privateRoot,'-Nonce',c.nonce,'-Path',c.keyBackup],{encoding:'utf8',timeout:15000,windowsHide:true})
 assert.equal(vault.status,0);let key=vault.stdout.trim();assert.equal(Buffer.from(key,'base64').length,32)
 if(c.mode==='wrong-key'){const wrong=Buffer.from(key,'base64');wrong[0]^=1;key=wrong.toString('base64');wrong.fill(0)}
 if(c.mode==='missing-key')key=''
 process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=key;key=''
 let calls=0
 const execute=async target=>{
  assert.equal(target.kind,'cloudinary');assert.match(target.id,/^synthetic-cutover-/);calls++
  if(c.mode==='fail')throw Error('SYNTHETIC_PROVIDER_BODY_NEVER_LOGGED')
  if(c.mode==='gate'){
   process.send?.({event:'SYNTHETIC_DELIVERY_STARTED'})
   await new Promise((ok,reject)=>{const timeout=setTimeout(()=>reject(Error('GATE_TIMEOUT')),2500);process.once('message',m=>{clearTimeout(timeout);assert.deepEqual(m,{command:'release'});ok()})})
  }
  return true
 }
 phase='BATCH';const result=await load('src/lib/documentCleanupWorker').runDocumentCleanupBatch(db,c.workerRole,execute)
 phase='RESULT'
 process.send?.({event:'SYNTHETIC_WORKER_RESULT',...result,calls})
 process.stdout.write(JSON.stringify({event:'SYNTHETIC_WORKER_RESULT',...result,calls})+'\n')
}catch(error){
 const errorClass=error?.code==='ERR_ASSERTION'?'ASSERTION':error?.meta?.code==='42501'?'PERMISSION':/^P\d{4}$/.test(error?.code||'')?'DATABASE':['ENOENT','EACCES','EPERM'].includes(error?.code)?'FILESYSTEM':'REFUSED'
 process.send?.({event:'SYNTHETIC_WORKER_REFUSAL',phase,errorClass})
 process.stderr.write('SYNTHETIC_CUTOVER_WORKER_REFUSED\n');process.exitCode=1
}
finally{await db?.$disconnect();delete process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY;process.disconnect?.()}
