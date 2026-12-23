import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync,readFileSync,realpathSync,lstatSync,existsSync} from 'node:fs'
import {resolve,dirname,join,sep,posix} from 'node:path'

export const RELEASE62='672f3cb2301c27ab1a4963cf912dd6378a14a4a0'
export const ATOMIC66='62a6e7b218799b1822ca856bbd44232e0f167a8a'
export function digest(bytes){return createHash('sha256').update(bytes).digest('hex')}
export function childPath(root,path){const a=resolve(root),b=resolve(path);assert.ok(b.startsWith(a+sep));return b}
export function regular(path){
 let current=resolve(path)
 while(true){const stat=lstatSync(current);assert.ok(!stat.isSymbolicLink()&&(stat.isFile()||stat.isDirectory()),'reparse or special fixture refused');const parent=dirname(current);if(parent===current)break;current=parent}
}

// Frozen public source only; no worktree, environment or local private files are copied.
export function materialize(repo,root,revision,label){
 assert.ok([RELEASE62,ATOMIC66].includes(revision));assert.match(label,/^[a-z0-9-]+$/)
 const target=childPath(root,join(root,label));assert.ok(!existsSync(target));mkdirSync(target)
 const tree=spawnSync('git',['-C',repo,'ls-tree','-r','--full-tree','--format=%(objectname) %(path)',revision,'--','src','prisma/schema.prisma','package.json','package-lock.json','certs','scripts/document-cleanup-worker.mjs','scripts/security/cleanup-role-profile.sql'],{encoding:'utf8',maxBuffer:4*1024*1024})
 assert.equal(tree.status,0);const entries=tree.stdout.trim().split(/\r?\n/).map(line=>{const [sha,...tail]=line.split(' ');const path=tail.join(' ');assert.match(sha,/^[a-f0-9]{40}$/);assert.match(path,/^[A-Za-z0-9_./()[\]-]+$/);assert.ok(path.startsWith('src/')||path.startsWith('certs/')||['prisma/schema.prisma','package.json','package-lock.json','scripts/document-cleanup-worker.mjs','scripts/security/cleanup-role-profile.sql'].includes(path));return {sha,path}})
 assert.ok(entries.length>100)
 const batch=spawnSync('git',['-C',repo,'cat-file','--batch'],{input:entries.map(x=>x.sha+'\n').join(''),maxBuffer:64*1024*1024})
 assert.equal(batch.status,0);let cursor=0;const files=[]
 for(const entry of entries){
  const end=batch.stdout.indexOf(10,cursor);assert.ok(end>cursor)
  const [sha,type,sizeRaw]=batch.stdout.subarray(cursor,end).toString('ascii').split(' '),size=Number(sizeRaw)
  assert.equal(sha,entry.sha);assert.equal(type,'blob');assert.ok(Number.isInteger(size)&&size>=0&&size<4*1024*1024)
  const bytes=batch.stdout.subarray(end+1,end+1+size);assert.equal(bytes.length,size);assert.equal(batch.stdout[end+1+size],10);cursor=end+size+2
  const path=childPath(target,join(target,entry.path));mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes,{flag:'wx'});regular(path)
  files.push({path:entry.path,gitBlob:sha,sha256:digest(bytes)})
 }
 assert.equal(cursor,batch.stdout.length)
 const manifest={version:1,source:revision,label,files,treeSha256:digest(Buffer.from(JSON.stringify(files)))}
 writeFileSync(join(target,'ARTIFACT.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
 return {root:realpathSync(target),manifest}
}
export function verifyArtifact(root,expected){
 regular(root);regular(join(root,'ARTIFACT.json'));const m=JSON.parse(readFileSync(join(root,'ARTIFACT.json'),'utf8'));assert.equal(m.source,expected)
 assert.equal(m.treeSha256,digest(Buffer.from(JSON.stringify(m.files))))
 const trusted=spawnSync('git',['ls-tree','-r','--full-tree','--format=%(objectname) %(path)',expected,'--','src','prisma/schema.prisma','package.json','package-lock.json','certs','scripts/document-cleanup-worker.mjs','scripts/security/cleanup-role-profile.sql'],{encoding:'utf8',maxBuffer:4*1024*1024})
 assert.equal(trusted.status,0);const entries=new Map(trusted.stdout.trim().split(/\r?\n/).map(line=>[line.slice(41),line.slice(0,40)]));assert.equal(m.files.length,entries.size)
 const seen=new Set()
 for(const f of m.files){
  assert.ok(!seen.has(f.path));seen.add(f.path);assert.equal(entries.get(f.path),f.gitBlob)
  const path=childPath(root,join(root,f.path));regular(path);const bytes=readFileSync(path);assert.equal(digest(bytes),f.sha256)
  assert.equal(createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex'),f.gitBlob)
 }
 return m
}

export function sourceLoader(artifactRoot,client,actor,require,ts,effect=async()=>{throw Error('UNEXPECTED_SYNTHETIC_PROVIDER_CALL')}){
 const cache=new Map()
 function load(path){
  const key=posix.normalize(path).replace(/\.ts$/,'');assert.ok(key.startsWith('src/')&&!key.includes('../'))
  if(key==='src/lib/prisma')return {prisma:client}
  if(key==='src/lib/auth')return {getUser:async()=>actor,getOrganizationId:u=>u.organizationId}
  if(key==='src/lib/assignmentDelivery')return {dispatchAssignmentPush:async()=>{}}
  if(key==='src/lib/cloudinary')return {deleteCloudinaryResource:effect,deleteCloudinaryDocumentResources:async documents=>{
   // The old artifact is exercised only with fileless rows. A real target is a
   // test refusal, never a provider fallback.
   for(const d of documents)if(d.publicId&&!d.publicId.startsWith('local:')&&d.storageProvider!=='dropbox')await effect(d.publicId)
   return 0
  }}
  if(key==='src/lib/dropbox')return {getDropboxSettings:()=>({accessToken:''}),deleteDropboxFile:effect}
  if(cache.has(key))return cache.get(key)
  const exports={};cache.set(key,exports)
  const {outputText}=ts.transpileModule(readFileSync(childPath(artifactRoot,join(artifactRoot,key+'.ts')),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}})
  new Function('require','exports',outputText)(id=>id.startsWith('@/')?load('src/'+id.slice(2)):id.startsWith('.')?load(posix.join(dirname(key).replaceAll('\\','/'),id)):require(id),exports)
  return exports
 }
 return {load,cache}
}
