import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtemp,writeFile,readFile,unlink,rmdir,realpath,lstat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {awaitWorkerGate,isOutboxNoAclRefusal} from './worker-control.mjs'

test('real child refusal before delivery is observed and a bounded receipt is written', {timeout:15000},async()=>{
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|pathext|comspec|temp|tmp|userprofile|localappdata|appdata)$/i.test(k)))
 const child=spawn(process.execPath,[fileURLToPath(new URL('./worker-child.mjs',import.meta.url))],{env:{...env,ISSUE57_CUTOVER_CHILD:'owned-local-synthetic-only'},stdio:['pipe','pipe','pipe','ipc'],windowsHide:true})
 let stdout='',stderr='',failure
 child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x)
 child.on('message',x=>{failure=x})
 const result=new Promise((_,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error('UNEXPECTED_CHILD_TIMEOUT'))},8000)
  child.on('error',()=>{clearTimeout(timer);reject(Error('UNEXPECTED_CHILD_START_FAILURE'))})
  child.on('close',code=>{clearTimeout(timer);if(code===1)reject(Error('EXPECTED_EARLY_CHILD_REFUSAL'));else reject(Error('UNEXPECTED_CHILD_EXIT'))})
 })
 // Fails the first loopback assertion, before any file, dependency or DB access.
 child.stdin.end(JSON.stringify({workerUrl:'postgresql://synthetic@not-loopback.invalid/no_database'}))
 await assert.rejects(awaitWorkerGate(new Promise(()=>{}),result,10000),/EXPECTED_EARLY_CHILD_REFUSAL/)
 assert.deepEqual(failure,{event:'SYNTHETIC_WORKER_REFUSAL',phase:'CONFIG',errorClass:'ASSERTION'})
 assert.equal(stdout,'');assert.equal(stderr,'SYNTHETIC_CUTOVER_WORKER_REFUSED\n');assert.equal(child.exitCode,1)
 const parent=await realpath(tmpdir()),root=await mkdtemp(join(parent,'legalhub-cutover-control-')),nonce=randomUUID(),marker=join(root,'OWNED.txt'),receipt=join(root,'receipt.json')
 await writeFile(marker,nonce,{flag:'wx'})
 try{
  const safe={event:'CUTOVER_EARLY_CHILD_RECEIPT_PASS',caught:true,phase:failure.phase,errorClass:failure.errorClass,databaseConnections:0,remainingChildren:0}
  await writeFile(receipt,JSON.stringify(safe),{flag:'wx'});assert.deepEqual(JSON.parse(await readFile(receipt,'utf8')),safe)
 }finally{
  const absolute=await realpath(root);assert.equal(dirname(absolute),parent);assert.ok(basename(absolute).startsWith('legalhub-cutover-control-'));assert.equal((await lstat(absolute)).isSymbolicLink(),false);assert.equal(await readFile(marker,'utf8'),nonce)
  await unlink(receipt);await unlink(marker);await rmdir(absolute)
 }
})

test('delivery start wins while later worker failure remains observed',async()=>{
 let rejectResult
 const result=new Promise((_,reject)=>rejectResult=reject)
 await awaitWorkerGate(Promise.resolve(),result,100)
 rejectResult(Error('SYNTHETIC_LATER_FAILURE'))
 await assert.rejects(result,/SYNTHETIC_LATER_FAILURE/)
})

test('only the observed outbox permission wrapper is accepted among unknown driver errors',()=>{
 const unknown=message=>({name:'PrismaClientUnknownRequestError',message})
 assert.equal(isOutboxNoAclRefusal(unknown('DocumentCleanupJob query: PostgresError { code: "42501", localized message omitted }')),true)
 assert.equal(isOutboxNoAclRefusal({meta:{code:'42501'}}),true)
 assert.equal(isOutboxNoAclRefusal({code:'P1010',meta:{modelName:'DocumentCleanupJob'}}),true)
 for(const error of [
  {name:'Error',message:'DocumentCleanupJob code: "42501"'},
  unknown('OtherModel code: "42501"'),
  unknown('OtherDocumentCleanupJob code: "42501"'),
  unknown('DocumentCleanupJobShadow code: "42501"'),
  unknown('DocumentCleanupJob code: "42P01"'),
  unknown('DocumentCleanupJob incidental42501'),
  {code:'P1010',meta:{modelName:'OtherModel'}},
  {code:'P1010'}
 ])assert.equal(isOutboxNoAclRefusal(error),false)
})

test('recovery helper refuses missing configuration with a fixed phase and no raw error',async()=>{
 const parent=await realpath(tmpdir()),root=await mkdtemp(join(parent,'legalhub-profile-refusal-'))
 try{
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|pathext|comspec|temp|tmp|userprofile|localappdata|appdata)$/i.test(k)))
  const r=spawnSync('pwsh.exe',['-NoProfile','-File',fileURLToPath(new URL('./recovery-proof.ps1',import.meta.url)),'-Root',root,'-Nonce','0'.repeat(32),'-ExpectedBinding','0'.repeat(64)],{env,encoding:'utf8',timeout:15000,windowsHide:true})
  assert.equal(r.status,1);assert.equal(r.stderr,'');assert.deepEqual(JSON.parse(r.stdout),{event:'OWNED_RECOVERY_POST_PROFILE_REFUSED',phase:'CONFIG'})
 }finally{const absolute=await realpath(root);assert.equal(dirname(absolute),parent);assert.ok(basename(absolute).startsWith('legalhub-profile-refusal-'));assert.equal((await lstat(absolute)).isSymbolicLink(),false);await rmdir(absolute)}
})
