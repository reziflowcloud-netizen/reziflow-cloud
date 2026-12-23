// Continuation of the real owned Runner transition, never a raw-applied substitute.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync,existsSync,realpathSync,lstatSync} from 'node:fs'
import {resolve,dirname,join,sep,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomBytes,randomUUID} from 'node:crypto'
import {spawn,spawnSync} from 'node:child_process'
import {materialize,verifyArtifact,sourceLoader,digest,childPath,regular,RELEASE62,ATOMIC66} from './artifact.mjs'
import {awaitWorkerGate,isOutboxNoAclRefusal} from './worker-control.mjs'

const here=dirname(fileURLToPath(import.meta.url)),source=resolve(here,'../..')
assert.equal(process.env.TRANSITION_QA_CUTOVER,'owned-local-synthetic-only')
assert.ok(!process.env.DEBUG&&!process.env.RUST_LOG&&!process.env.PRISMA_QUERY_ENGINE_LOG_LEVEL)
const stage=process.env.TRANSITION_QA_STAGE;assert.ok(['before','after'].includes(stage))
function safePath(value){assert.ok(typeof value==='string'&&isAbsolute(value));regular(value);return realpathSync(value)}
const privateRoot=safePath(process.env.TRANSITION_QA_PRIVATE_ROOT)
const depRoot=safePath(process.env.TRANSITION_QA_DEPENDENCY_ROOT||source)
const ownerUrl=new URL(process.env.TRANSITION_QA_OWNER_URL||'about:blank'),runtimeUrl=new URL(process.env.TRANSITION_QA_RUNTIME_URL||'about:blank'),workerUrl=new URL(process.env.TRANSITION_QA_WORKER_URL||'about:blank')
for(const u of [ownerUrl,runtimeUrl,workerUrl]){
 assert.equal(u.protocol,'postgresql:');assert.equal(u.hostname,'127.0.0.1');assert.ok(u.port&&u.port!=='5432');assert.match(u.pathname,/^\/legalhub_runner_synthetic_[a-z0-9_]+$/)
 assert.equal(u.port,ownerUrl.port);assert.equal(u.pathname,ownerUrl.pathname);assert.equal(u.hash,'')
}
const runtimeRole=decodeURIComponent(runtimeUrl.username),workerRole=decodeURIComponent(workerUrl.username)
assert.equal(runtimeRole,'transition_runtime_qa');assert.equal(workerRole,'transition_worker_qa')
assert.notEqual(ownerUrl.username,runtimeUrl.username);assert.notEqual(ownerUrl.username,workerUrl.username)
const expectedBinding=process.env.TRANSITION_QA_TARGET_BINDING;assert.match(expectedBinding||'',/^[a-f0-9]{64}$/)
const expectedData=safePath(process.env.TRANSITION_QA_OWNED_DATA_DIRECTORY)
const pgBin=safePath(process.env.TRANSITION_QA_POSTGRES_BIN)
const receiptPath=childPath(privateRoot,resolve(process.env.TRANSITION_QA_RECEIPT_PATH||join(privateRoot,'cutover-'+stage+'.json')))
const require=createRequire(resolve(depRoot,'package.json')),{PrismaClient,Prisma}=require('@prisma/client'),{NextRequest}=require('next/server'),ts=require('typescript')
assert.equal(Prisma.prismaVersion.client,'5.22.0')
for(const f of ['package.json','package-lock.json','prisma/schema.prisma'])assert.equal(readFileSync(join(depRoot,f),'utf8').replaceAll('\r\n','\n'),readFileSync(join(source,f),'utf8').replaceAll('\r\n','\n'))
assert.equal(spawnSync('git',['-C',source,'diff','--exit-code',ATOMIC66,'--','src','prisma','certs','package.json','package-lock.json','scripts/document-cleanup-worker.mjs','scripts/security/cleanup-role-profile.sql'],{encoding:'utf8'}).status,0)
const baseEnv=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|windir|path|pathext|comspec|temp|tmp|userprofile|localappdata|appdata)$/i.test(k)))
Object.assign(baseEnv,{CHECKPOINT_DISABLE:'1',PRISMA_HIDE_UPDATE_MESSAGE:'1',NEXT_TELEMETRY_DISABLED:'1'})
process.env.NOTIFICATIONS_ENABLED='true';process.env.NOTIFICATION_EVENTS_ENABLED='true';process.env.JWT_SECRET=randomBytes(48).toString('base64url')
const checks=[],report={event:'ISSUE57_STAGED_CUTOVER_RESULTS',version:1,stage,status:'RUNNING',source62:RELEASE62,atomicSource:ATOMIC66,checks,authContextStubbed:true,actualHandlers:true,actualWorkerService:true,productionConnections:0,providerCalls:0,realSecretsRead:0,productionActor:'UNKNOWN',productionRoleSelected:false,actualProviderReadiness:false}
const clients=new Set(),children=new Set();let owner,context
const newClient=u=>{const url=new URL(u);url.searchParams.set('connection_limit','2');url.searchParams.set('connect_timeout','5');const c=new PrismaClient({datasourceUrl:url.href,log:[]});clients.add(c);return c}
async function closeClients(){await Promise.all([...clients].map(x=>x.$disconnect()));clients.clear()}
const oldError=console.error,oldWarn=console.warn,oldLog=console.log,oldInfo=console.info;console.error=()=>{};console.warn=()=>{};console.log=()=>{};console.info=()=>{}
const permission=e=>e?.meta?.code==='42501'
async function check(name,run){report.currentCheck=name;await run();checks.push({name,status:'PASS'});delete report.currentCheck}
async function metadata(db,expectedCount){
 const [m]=await db.$queryRaw`SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS binding,current_setting('data_directory') AS directory FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()`
 assert.equal(m.binding,expectedBinding);assert.equal(realpathSync(m.directory),expectedData)
 const [l]=await db.$queryRaw`SELECT count(*)::int AS applied,count(*) FILTER(WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL)::int AS bad FROM "_prisma_migrations"`
 assert.equal(l.applied,expectedCount);assert.equal(l.bad,0)
 const [o]=await db.$queryRaw`SELECT to_regclass('public."DocumentCleanupJob"') IS NOT NULL AS present`;assert.equal(o.present,expectedCount===56)
}
let providerEffects=0
function send(artifact,db,user,url,mode){
 // Admission refuses the unsafe old artifact before loading its handler under new rights.
 assert.ok(mode==='legacy-synthetic-owner-model'||mode==='restricted')
 if(artifact.manifest.source===RELEASE62&&mode!=='legacy-synthetic-owner-model')throw Error('UNSAFE62_RESTRICTED_ROUTE_REFUSED')
 if(mode==='legacy-synthetic-owner-model')assert.equal(new URL(url).username,ownerUrl.username)
 else assert.equal(new URL(url).username,runtimeUrl.username)
 const {load,cache}=sourceLoader(artifact.root,db,user,require,ts,async()=>{providerEffects++;throw Error('UNEXPECTED_SYNTHETIC_PROVIDER_CALL')})
 const call=async(path,{method='GET',body,params}={})=>{
  const req=new NextRequest('http://127.0.0.1/api/'+path,{method,headers:{'Content-Type':'application/json','X-LegalHub-Create-Request':randomUUID()},...(body===undefined?{}:{body:JSON.stringify(body)})})
  const res=await load('src/app/api/'+path.split('?')[0]+'/route')[method](req,{params:Promise.resolve(params)})
  return {status:res.status,body:await res.json()}
 }
 return {call,cache}
}
async function fixture(db,org,{file=false}={}){
 const client=await db.client.create({data:{organizationId:org,firstName:'SYNTHETIC',lastName:'Cutover'}})
 const item=await db.case.create({data:{organizationId:org,clientId:client.id,status:'Архив'}})
 const comment=await db.comment.create({data:{caseId:item.id,text:'SYNTHETIC',author:'SYNTHETIC'}})
 await db.commentRevision.create({data:{commentId:comment.id,previousText:'SYNTHETIC',version:1,editorId:1,editorName:'SYNTHETIC'}})
 await db.statusHistory.create({data:{caseId:item.id,toStatus:'SYNTHETIC',changedBy:'SYNTHETIC'}})
 if(file)await db.caseDocument.create({data:{caseId:item.id,name:'SYNTHETIC',publicId:'synthetic-cutover-'+randomUUID(),storageProvider:'cloudinary'}})
 return {client,item,comment}
}
const contextPath=join(privateRoot,'cutover-context.json')
function saveContext(){writeFileSync(contextPath,JSON.stringify(context,null,2),{flag:'w'})}
function artifactFrom(name,revision){const root=childPath(context.root,context[name]);return {root,manifest:verifyArtifact(root,revision)}}
function exactDependencyRuntime(artifact){
 // Node resolves static package imports from the entry file, not its cwd.
 // Use the existing generated-client tree only after binding ALL declared #66
 // source/runtime files to the independently retained Git-byte artifact.
 for(const f of artifact.manifest.files){
  const path=childPath(depRoot,join(depRoot,f.path));regular(path);const actual=readFileSync(path)
  if(digest(actual)!==f.sha256){
   // A regular Windows checkout may expand textual Git LF to CRLF.
   assert.ok(!actual.includes(0));assert.equal(digest(Buffer.from(actual.toString('utf8').replaceAll('\r\n','\n'))),f.sha256)
  }
 }
 return childPath(depRoot,join(depRoot,'scripts/document-cleanup-worker.mjs'))
}
async function identity(db,role){const [x]=await db.$queryRaw`SELECT current_user AS actual,session_user AS session,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,(SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS memberships FROM pg_roles r WHERE rolname=current_user`;assert.equal(x.actual,role);assert.equal(x.session,role);for(const n of ['rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls','rolinherit'])assert.equal(x[n],false);assert.equal(x.memberships,0)}
async function workerAttestation(db,physicalBinding){
 const [x]=await db.$queryRaw`SELECT current_database() AS database,d.oid::text AS oid,inet_server_port() AS port,extract(epoch from pg_postmaster_start_time())::text AS started FROM pg_database d WHERE d.datname=current_database()`
 return {...x,physicalBinding}
}
let originalWorkerAttestation
function workerProcess({artifact,dbUrl=workerUrl.href,physicalBinding=expectedBinding,attestation=originalWorkerAttestation,mode='deliver',onStarted}={}){
 assert.equal(context.supervisorPaused,false,'paused supervisor cannot admit a worker')
 assert.equal(attestation.physicalBinding,physicalBinding)
 const child=spawn(process.execPath,[join(here,'worker-child.mjs')],{cwd:source,env:{...baseEnv,ISSUE57_CUTOVER_CHILD:'owned-local-synthetic-only'},stdio:['pipe','pipe','pipe','ipc'],windowsHide:true})
 children.add(child);let stdout='',stderr='';child.stdout.on('data',b=>{stdout+=b;assert.ok(stdout.length<8192)});child.stderr.on('data',b=>{stderr+=b;assert.ok(stderr.length<8192)})
 const result=new Promise((ok,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error('OWNED_WORKER_TIMEOUT'))},15000)
  child.on('message',m=>{
   if(m?.event==='SYNTHETIC_DELIVERY_STARTED')onStarted?.(child)
   if(m?.event==='SYNTHETIC_WORKER_REFUSAL'){
    const phases=['CONFIG','ARTIFACT','DEPENDENCIES','IDENTITY','WORKER_GUARD','KEY_RECOVERY','BATCH','RESULT'],classes=['ASSERTION','PERMISSION','DATABASE','FILESYSTEM','REFUSED']
    report.workerFailure=phases.includes(m.phase)&&classes.includes(m.errorClass)?{phase:m.phase,errorClass:m.errorClass}:{phase:'UNKNOWN',errorClass:'REFUSED'}
   }
  })
  child.on('error',()=>{clearTimeout(timer);children.delete(child);reject(Error('OWNED_WORKER_START_REFUSED'))})
  child.on('close',code=>{clearTimeout(timer);children.delete(child);if(code!==0)return reject(Error('OWNED_WORKER_REFUSED'));try{const r=JSON.parse(stdout);assert.equal(r.event,'SYNTHETIC_WORKER_RESULT');assert.equal(stderr,'');ok(r)}catch{reject(Error('OWNED_WORKER_RESULT_REFUSED'))}})
 })
 child.stdin.end(JSON.stringify({artifactRoot:artifact.root,depRoot,workerUrl:dbUrl,workerRole,keyBackup:context.keyBackup,privateRoot:context.root,nonce:context.nonce,expectedBinding:physicalBinding,attestation,mode}))
 return {child,result}
}
async function enqueue(app,db,org){const f=await fixture(db,org,{file:true});const r=await app.call('clients/[id]',{method:'DELETE',params:{id:f.client.id}});assert.equal(r.status,200);assert.equal(r.body.fileCleanup.status,'pending');assert.equal(await owner.client.count({where:{id:f.client.id}}),0);const job=await owner.documentCleanupJob.findFirstOrThrow({where:{organizationId:org,status:'pending'},orderBy:{createdAt:'desc'}});assert.ok(job.encryptedPayload.startsWith('v1.')&&!job.encryptedPayload.includes('synthetic-cutover-'));return job}
function native(exe,args,label,env={}){const run=spawnSync(join(pgBin,exe),args,{env:{...baseEnv,...env},encoding:'utf8',timeout:60000,windowsHide:true,maxBuffer:16384});assert.equal(run.status,0,label);return run.stdout}

try{
 owner=newClient(ownerUrl.href);await metadata(owner,stage==='before'?55:56)
 originalWorkerAttestation=await workerAttestation(owner,expectedBinding)
 if(stage==='before'){
  assert.ok(!existsSync(contextPath));const nonce=randomBytes(16).toString('hex'),root=childPath(privateRoot,join(privateRoot,'cutover-'+nonce));mkdirSync(root);writeFileSync(join(root,'CUTOVER_OWNED.txt'),nonce,{flag:'wx'})
  const legacy=materialize(source,root,RELEASE62,'legacy62'),candidate=materialize(source,root,ATOMIC66,'candidate66'),retained=materialize(source,root,ATOMIC66,'retained66')
  assert.notEqual(candidate.root,retained.root);assert.equal(candidate.manifest.treeSha256,retained.manifest.treeSha256)
  context={version:1,nonce,root,targetBinding:expectedBinding,dataDirectory:expectedData,legacy:legacy.root,candidate:candidate.root,retained:retained.root,artifactDigests:{legacy:legacy.manifest.treeSha256,candidate:candidate.manifest.treeSha256,retained:retained.manifest.treeSha256},supervisorPaused:true}
  const a=await owner.organization.create({data:{name:'SYNTHETIC Cutover A',slug:'cutover-a-'+nonce}}),b=await owner.organization.create({data:{name:'SYNTHETIC Cutover B',slug:'cutover-b-'+nonce}})
  const actor=await owner.user.create({data:{organizationId:a.id,name:'SYNTHETIC',email:nonce+'@example.invalid',password:'synthetic-not-login',role:'owner'}}),other=await owner.user.create({data:{organizationId:b.id,name:'SYNTHETIC',email:'other-'+nonce+'@example.invalid',password:'synthetic-not-login',role:'owner'}})
  context.a=a.id;context.b=b.id;context.actor=actor;context.other=other
  const oldApp=send(legacy,owner,actor,ownerUrl.href,'legacy-synthetic-owner-model'),newBefore=send(candidate,owner,actor,ownerUrl.href,'legacy-synthetic-owner-model')
  await check('exact62 runs only on a clearly synthetic legacy-owner model before the switch',async()=>{
   assert.equal((await oldApp.call('clients')).status,200)
   assert.equal((await oldApp.call('tasks',{method:'POST',body:{title:'SYNTHETIC legacy',assignedToId:actor.id,dueDate:'2026-12-23'}})).status,200)
   const f=await fixture(owner,a.id);assert.equal((await oldApp.call('cases/[id]',{method:'DELETE',params:{id:f.item.id}})).status,200)
  })
  await check('atomic66 fileless pre-switch reads/writes/delete are compatible with exact62 schema on the synthetic old actor',async()=>{
   assert.equal((await newBefore.call('clients')).status,200)
   assert.equal((await newBefore.call('tasks',{method:'POST',body:{title:'SYNTHETIC atomic pre-switch',assignedToId:actor.id,dueDate:'2026-12-23'}})).status,200)
   const f=await fixture(owner,a.id);assert.equal((await newBefore.call('cases/[id]',{method:'DELETE',params:{id:f.item.id}})).status,200)
  })
  await check('atomic66 file-bearing delete refuses on pre-outbox schema and preserves every tested child without provider effects',async()=>{
   const f=await fixture(owner,a.id,{file:true});process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=randomBytes(32).toString('base64')
   const counts=()=>Promise.all([owner.client.count({where:{id:f.client.id}}),owner.case.count({where:{id:f.item.id}}),owner.comment.count({where:{id:f.comment.id}}),owner.commentRevision.count({where:{commentId:f.comment.id}}),owner.statusHistory.count({where:{caseId:f.item.id}}),owner.caseDocument.count({where:{caseId:f.item.id}})])
   const before=await counts(),effects=providerEffects;assert.deepEqual(before,[1,1,1,1,1,1]);assert.equal((await newBefore.call('clients/[id]',{method:'DELETE',params:{id:f.client.id}})).status,500);assert.deepEqual(await counts(),before);assert.equal(providerEffects,effects);delete process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY
  })
  await check('admission gate rejects62 before any handler is loaded with restricted credentials',async()=>{
   assert.throws(()=>send(legacy,null,actor,runtimeUrl.href,'restricted'),/UNSAFE62_RESTRICTED_ROUTE_REFUSED/)
   context.legacyStopped=true;context.activeArtifact='candidate66';context.restrictedActivated=false;assert.equal(context.supervisorPaused,true)
  })
  saveContext();report.simulatedLegacyActorOnly=true;report.productionPreSwitchCompatibility='UNKNOWN';report.independentArtifactFiles=retained.manifest.files.length
 }else{
  regular(contextPath);context=JSON.parse(readFileSync(contextPath,'utf8'));assert.equal(context.version,1);childPath(privateRoot,context.root);regular(context.root);assert.equal(context.targetBinding,expectedBinding);assert.equal(context.dataDirectory,expectedData);regular(join(context.root,'CUTOVER_OWNED.txt'));assert.equal(readFileSync(join(context.root,'CUTOVER_OWNED.txt'),'utf8'),context.nonce);assert.equal(context.legacyStopped,true);assert.equal(context.supervisorPaused,true)
  const candidate=artifactFrom('candidate',ATOMIC66),retained=artifactFrom('retained',ATOMIC66),legacy=artifactFrom('legacy',RELEASE62)
  assert.equal(candidate.manifest.treeSha256,context.artifactDigests.candidate);assert.equal(retained.manifest.treeSha256,context.artifactDigests.retained)
  const appDb=newClient(runtimeUrl.href);await identity(appDb,runtimeRole)
  let app=send(candidate,appDb,context.actor,runtimeUrl.href,'restricted');context.restrictedActivated=true
  await check('restricted runtime is activated only after real migration and fresh post-profile validation while62 stays stopped',async()=>{
   assert.equal(context.activeArtifact,'candidate66');assert.throws(()=>send(legacy,null,context.actor,runtimeUrl.href,'restricted'),/UNSAFE62_RESTRICTED_ROUTE_REFUSED/)
   const [flags]=await owner.$queryRaw`SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='public."DocumentCleanupJob"'::regclass`;assert.equal(flags.relrowsecurity,true);assert.equal(flags.relforcerowsecurity,true)
   await assert.rejects(appDb.$executeRawUnsafe('DELETE FROM public."StatusHistory" WHERE false'),permission)
   await assert.rejects(appDb.$executeRawUnsafe('SELECT * FROM public."DocumentCleanupJob"'),permission)
  })
  await check('actual66 scoped CRM reads/writes/delete and foreign tenant refusal work on resulting post-schema rights',async()=>{
   const foreign=await fixture(owner,context.b),own=await fixture(appDb,context.a)
   const listed=await app.call('clients');assert.equal(listed.status,200);assert.ok(!JSON.stringify(listed.body).includes(foreign.client.id))
   assert.equal((await app.call('tasks',{method:'POST',body:{title:'SYNTHETIC restricted',assignedToId:context.actor.id,dueDate:'2026-12-23'}})).status,200)
   assert.equal((await app.call('cases/[id]',{method:'DELETE',params:{id:foreign.item.id}})).status,404)
   assert.equal((await app.call('cases/[id]',{method:'DELETE',params:{id:own.item.id}})).status,200)
   assert.equal(await owner.case.count({where:{id:foreign.item.id}}),1)
  })
  await check('independently retained66 artifact replaces candidate without restoring old grants or attaching62',async()=>{
   await appDb.$disconnect();clients.delete(appDb);const rollbackDb=newClient(runtimeUrl.href)
   const recovered=send(retained,rollbackDb,context.actor,runtimeUrl.href,'restricted');assert.notEqual(recovered.cache,app.cache);app=recovered;context.activeArtifact='retained66';context.restrictedActivated=true
   assert.equal((await app.call('clients')).status,200);const f=await fixture(rollbackDb,context.a);assert.equal((await app.call('clients/[id]',{method:'DELETE',params:{id:f.client.id}})).status,200)
   await assert.rejects(rollbackDb.$executeRawUnsafe('DELETE FROM public."StatusHistory" WHERE false'),permission)
  })
  const key=randomBytes(32).toString('base64');context.keyBackup=join(context.root,'synthetic-cleanup-key.dpapi')
  const saved=spawnSync('pwsh.exe',['-NoProfile','-File',join(here,'synthetic-key-vault.ps1'),'-Mode','Save','-Root',context.root,'-Nonce',context.nonce,'-Path',context.keyBackup],{input:key,encoding:'utf8',timeout:15000,windowsHide:true,env:baseEnv});assert.equal(saved.status,0);assert.equal(saved.stdout.trim(),'SYNTHETIC_KEY_SAVED');process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY=key
  let activeDb=[...clients].find(c=>c!==owner);assert.ok(activeDb)
  const pausedJob=await enqueue(app,activeDb,context.a)
  await check('paused supervisor and actual disabled CLI leave committed encrypted jobs untouched',async()=>{
   assert.throws(()=>workerProcess({artifact:retained}),/paused supervisor/)
   const entry=exactDependencyRuntime(retained)
   const r=spawnSync(process.execPath,[entry],{cwd:depRoot,env:{...baseEnv,NODE_ENV:'test',DOCUMENT_CLEANUP_WORKER_ENABLED:'false'},encoding:'utf8',timeout:15000,windowsHide:true})
   report.disabledCli={exitStatus:r.status,guardRefusal:r.stderr.includes('DOCUMENT_CLEANUP_WORKER_REFUSED_OR_UNAVAILABLE'),emptyStdout:r.stdout==='',sourcePinned:true}
   assert.equal(r.status,1);assert.equal(report.disabledCli.guardRefusal,true);assert.equal(r.stdout,'')
   const after=await owner.documentCleanupJob.findUniqueOrThrow({where:{id:pausedJob.id}});assert.equal(after.encryptedPayload,pausedJob.encryptedPayload);assert.equal(after.attempts,0)
  })
  await check('pause closes new admission and waits for actual in-flight bounded worker before declaring drained',async()=>{
   context.supervisorPaused=false;let signal;const started=new Promise(ok=>signal=ok)
   const work=workerProcess({artifact:retained,mode:'gate',onStarted:()=>signal()});await awaitWorkerGate(started,work.result)
   context.supervisorPaused=true;assert.equal(children.size,1);assert.throws(()=>workerProcess({artifact:retained}),/paused supervisor/)
   const boundedDrain=await Promise.race([work.result.then(()=>({status:'DRAINED'})),new Promise(ok=>setTimeout(()=>ok({status:'UNKNOWN'}),50))]);assert.equal(boundedDrain.status,'UNKNOWN');assert.equal(context.supervisorPaused,true);assert.equal(children.size,1)
   const row=await owner.documentCleanupJob.findUniqueOrThrow({where:{id:pausedJob.id}});assert.equal(row.status,'processing');assert.ok(row.leaseUntil>new Date())
   work.child.send({command:'release'});const done=await work.result;assert.equal(done.completed,1);assert.equal(children.size,0)
  })
  const recoveryJob=await enqueue(app,activeDb,context.a)
  await check('wrong or missing recovered key cannot deliver and retains retryable ciphertext',async()=>{
   for(const mode of ['wrong-key','missing-key']){context.supervisorPaused=false;const r=await workerProcess({artifact:retained,mode}).result;context.supervisorPaused=true;assert.equal(r.completed,0);assert.equal(r.calls,0);const row=await owner.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}});assert.equal(row.encryptedPayload,recoveryJob.encryptedPayload);assert.equal(row.lastError,'CLEANUP_FAILED');await owner.documentCleanupJob.update({where:{id:row.id},data:{notBefore:new Date(0)}})}
  })
  await check('paused public database backup/restore and separate key recovery survive worker loss with fresh target/profile proof',async()=>{
   report.recoveryPhase='BACKUP'
   assert.equal(children.size,0);context.supervisorPaused=true;delete process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY
   const before=await owner.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}});assert.ok(before.encryptedPayload)
   await closeClients();owner=null;activeDb=null;app=null
   const name=ownerUrl.pathname.slice(1)+'_recovery';assert.ok(name.length<=63);assert.match(name,/^legalhub_runner_synthetic_[a-z0-9_]+$/)
   const nativeEnv={PGPASSWORD:decodeURIComponent(ownerUrl.password)},common=['-h','127.0.0.1','-p',ownerUrl.port,'-U',decodeURIComponent(ownerUrl.username)]
   const archive=join(context.root,'synthetic-paused-public.dump')
   native('pg_dump.exe',[...common,'-d',ownerUrl.pathname.slice(1),'--format=custom','--schema=public','--no-owner','--no-acl','--file',archive],'owned queue backup',nativeEnv)
   regular(archive);assert.ok(readFileSync(archive).length>1024);const backupHash=digest(readFileSync(archive))
   report.recoveryPhase='RESTORE'
   native('createdb.exe',[...common,'-T','template0',name],'owned empty recovery database',nativeEnv)
   assert.equal(digest(readFileSync(archive)),backupHash)
   native('pg_restore.exe',[...common,'-d',name,'--clean','--if-exists','--single-transaction','--exit-on-error','--schema=public','--no-owner','--no-acl',archive],'owned public restore',nativeEnv)
   assert.equal(digest(readFileSync(archive)),backupHash)
   report.recoveryPhase='TARGET'
   const restoredOwner=new URL(ownerUrl);restoredOwner.pathname='/'+name;const restoredWorker=new URL(workerUrl);restoredWorker.pathname='/'+name
   const recoverDb=newClient(restoredOwner.href);const [binding]=await recoverDb.$queryRaw`SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') AS value,current_setting('data_directory') AS directory FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()`;assert.notEqual(binding.value,expectedBinding);assert.equal(realpathSync(binding.directory),expectedData)
   const copied=await recoverDb.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}});assert.equal(copied.encryptedPayload,before.encryptedPayload);assert.equal(copied.status,'pending')
   report.recoveryPhase='ACL_REFUSAL'
   const workerProbe=newClient(restoredWorker.href),workerLoad=sourceLoader(retained.root,workerProbe,null,require,ts)
   await identity(workerProbe,workerRole)
   await assert.rejects(workerProbe.$queryRawUnsafe('SELECT id FROM public."DocumentCleanupJob"'),permission)
   let refusedProviderEffects=0
   await assert.rejects(workerLoad.load('src/lib/documentCleanupWorker').runDocumentCleanupBatch(workerProbe,workerRole,async()=>{refusedProviderEffects++;throw Error('UNREACHABLE_PROVIDER')}),isOutboxNoAclRefusal)
   assert.equal(refusedProviderEffects,0)
   const refusedState=await recoverDb.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}}),queueState=row=>[row.encryptedPayload,row.status,row.attempts,row.notBefore.toISOString(),row.leaseUntil?.toISOString()||null,row.leaseToken,row.lastError,row.updatedAt.toISOString()]
   assert.deepEqual(queueState(refusedState),queueState(copied))
   await workerProbe.$disconnect();clients.delete(workerProbe)
   report.recoveryPhase='ACL_APPLY'
   const spec=JSON.parse(readFileSync(join(source,'scripts/local-maintenance/split-role-v2-contract.json'),'utf8'))
   let acl='REVOKE CREATE ON SCHEMA public FROM PUBLIC;REVOKE CREATE,TEMPORARY ON DATABASE "'+name+'" FROM PUBLIC;'
   for(const role of [runtimeRole,'transition_reader_qa',workerRole])acl+='GRANT USAGE ON SCHEMA public TO "'+role+'";GRANT CONNECT ON DATABASE "'+name+'" TO "'+role+'";'
   for(const t of spec.crud)acl+='GRANT SELECT,INSERT,UPDATE,DELETE ON public."'+t+'" TO "'+runtimeRole+'";'
   for(const t of spec.history)acl+='GRANT SELECT,INSERT ON public."'+t+'" TO "'+runtimeRole+'";'
   acl+='GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "'+runtimeRole+'";'
   acl+=readFileSync(join(source,'tests/local-maintenance/split-role-v2/mcp-crm-reader-reviewed.sql'),'utf8').replaceAll(':"reader_role"','"transition_reader_qa"')
   // Policies were restored. Only the exact previously reviewed effective ACLs
   // are reinstalled, in one transaction; no CREATE/DROP POLICY or wider grant.
   acl+='GRANT INSERT ON public."DocumentCleanupJob" TO "'+runtimeRole+'";GRANT SELECT ON public."DocumentCleanupJob" TO "'+workerRole+'";GRANT UPDATE("encryptedPayload",status,attempts,"notBefore","leaseUntil","leaseToken","lastError","updatedAt") ON public."DocumentCleanupJob" TO "'+workerRole+'";'
   const aclPath=join(context.root,'recovery-acl.sql');writeFileSync(aclPath,acl,{flag:'wx'})
   native('psql.exe',[...common,'-d',name,'-X','--single-transaction','--set','ON_ERROR_STOP=1','--file',aclPath],'separate transactional recovery ACL fixture',nativeEnv)
   report.recoveryPhase='PROFILE'
   const restoredRuntime=new URL(runtimeUrl);restoredRuntime.pathname='/'+name
   const envFile=join(context.root,'recovery.env');writeFileSync(envFile,'DIRECT_URL='+restoredOwner.href+'\nDATABASE_URL='+restoredRuntime.href+'\n',{flag:'wx'})
   for(const n of ['recovery-private','recovery-backups'])mkdirSync(join(context.root,n))
   const config={targetKind:'synthetic',environmentFile:envFile,expectedHost:'127.0.0.1',expectedApplicationHost:'127.0.0.1',privateDirectory:join(context.root,'recovery-private'),backupDirectory:join(context.root,'recovery-backups'),postgresBin:pgBin,nodeBin:dirname(process.execPath),applicationRole:runtimeRole,splitRolePolicyProfile:{version:2,stage:'split-outbox',runtimeRole,readerRole:'transition_reader_qa',workerRole}}
   writeFileSync(join(context.root,'recovery-config.json'),JSON.stringify(config),{flag:'wx'})
   const proof=spawnSync('pwsh.exe',['-NoProfile','-File',join(here,'recovery-proof.ps1'),'-Root',context.root,'-Nonce',context.nonce,'-ExpectedDataDirectory',expectedData,'-ExpectedBinding',binding.value,'-ExpectedPostgresBin',pgBin],{env:baseEnv,encoding:'utf8',timeout:30000,windowsHide:true})
   if(proof.status!==0){
    try{
     const refused=JSON.parse(proof.stdout.trim())
     if(Object.keys(refused).sort().join(',')==='event,phase'&&refused.event==='OWNED_RECOVERY_POST_PROFILE_REFUSED'&&['CONFIG','TOOLS','IDENTITY','STRUCTURE','CAPS','RUNTIME'].includes(refused.phase))report.recoveryPhase='PROFILE_'+refused.phase
    }catch{}
   }
   assert.equal(proof.status,0);assert.equal(JSON.parse(proof.stdout.trim()).event,'OWNED_RECOVERY_POST_PROFILE_PASS')
   report.recoveryPhase='CRM'
   const recoveredRuntimeDb=newClient(restoredRuntime.href),recoveredApp=send(retained,recoveredRuntimeDb,context.actor,restoredRuntime.href,'restricted')
   await identity(recoveredRuntimeDb,runtimeRole);assert.equal((await recoveredApp.call('clients')).status,200)
   assert.equal((await recoveredApp.call('tasks',{method:'POST',body:{title:'SYNTHETIC restored rollback',assignedToId:context.actor.id,dueDate:'2026-12-23'}})).status,200)
   const recoveredCase=await fixture(recoveredRuntimeDb,context.a);assert.equal((await recoveredApp.call('cases/[id]',{method:'DELETE',params:{id:recoveredCase.item.id}})).status,200)
   const recoveredForeign=await fixture(recoverDb,context.b);assert.equal((await recoveredApp.call('cases/[id]',{method:'DELETE',params:{id:recoveredForeign.item.id}})).status,404)
   report.recoveryPhase='WORKER'
   const recoveredAttestation=await workerAttestation(recoverDb,binding.value)
   context.supervisorPaused=false;const recovered=await workerProcess({artifact:retained,dbUrl:restoredWorker.href,physicalBinding:binding.value,attestation:recoveredAttestation}).result;context.supervisorPaused=true;assert.equal(recovered.completed,1);assert.equal(recovered.calls,1);assert.equal(children.size,0)
   const done=await recoverDb.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}});assert.equal(done.status,'done');assert.equal(done.encryptedPayload,'')
   report.recoveryPhase='SOURCE_QUEUE'
   owner=newClient(ownerUrl.href);const original=await owner.documentCleanupJob.findUniqueOrThrow({where:{id:recoveryJob.id}});assert.equal(original.status,'pending');assert.equal(original.encryptedPayload,before.encryptedPayload)
   report.recoveryPhysicalTargetDifferent=true;report.originalQueueNotReplayedOrMutatedByRecovery=true;report.queueRecovery='actual PostgreSQL public no-owner/no-ACL backup and restore, separate transactional ACL fixture and fresh post-profile/target proof';report.oldPlanReusedForRecovery=false;report.keyRecovery='new artificial DPAPI CurrentUser key backup read in fresh child';report.productionCrossMachineKeyRecovery='NOT_TESTED'
   report.recoveryPhase='COMPLETE'
  })
  saveContext();report.independentRollbackArtifact=true;report.source62RestrictedConnections=0;report.workerDelivery='at-least-once; local provider stub, no exactly-once claim';report.supervisorPausedAtExit=context.supervisorPaused
 }
 report.status='PASS';report.passed=checks.length
}catch(error){report.status='REFUSED';report.failedAfterChecks=checks.length;report.safeCode=typeof error?.code==='string'?error.code:error?.name||'REFUSED';if(typeof error?.actual==='number')report.assertionActual=error.actual;if(typeof error?.expected==='number')report.assertionExpected=error.expected;process.exitCode=1}
finally{
 if(context){context.supervisorPaused=true;report.supervisorPausedAtExit=true}
 const stop=[];for(const child of children){stop.push(new Promise(ok=>child.once('close',ok)));if(child.exitCode===null)child.kill()}
 await Promise.all(stop)
 await closeClients();delete process.env.DOCUMENT_CLEANUP_ENCRYPTION_KEY;console.error=oldError;console.warn=oldWarn;console.log=oldLog;console.info=oldInfo
 report.remainingWorkerChildren=children.size
 writeFileSync(receiptPath,JSON.stringify(report,null,2),{flag:'wx'});process.stdout.write(JSON.stringify(report)+'\n')
}
