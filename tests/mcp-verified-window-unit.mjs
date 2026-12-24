// New authorization input boundaries only; no database, profile vault or sockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { pinRequiredFiles, routeDigest, makePrismaUrl, validateEnvelope, observedAcquisitionClient } from '../scripts/security/mcp-verified-probe.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
const pkg=resolve('package.json');
function fixture(mode='synthetic') {
 const root=realpathSync.native(mkdtempSync(join(tmpdir(),'lh-verified-input-')));
 const marker=join(root,'MCP_VERIFIED_SYNTHETIC_8031920168'),provenance=join(root,'provenance');
 writeFileSync(marker,'synthetic-only-8031920168-v1');writeFileSync(provenance,'owned synthetic profile metadata');
 const cert=realpathSync.native(resolve('certs/supabase-prod-ca-2021.pem'));
 const base={purpose:'private-runtime',status:'ready',role:'lh_verified_fixture',username:'lh_verified_fixture',password:randomBytes(32).toString('base64url')+'@:/?#%+&=;[]\\!"é',host:mode==='synthetic'?'127.0.0.1':'pooler.synthetic.invalid',port:12345,database:'private_metadata_qa',binding:'b'.repeat(64),caFile:cert,approvedCaFile:cert,caSha256:sha(readFileSync(cert)),approvedCaSha256:sha(readFileSync(cert))};
 base.routeSha256=routeDigest(base);
 const envelope={version:1,authorization:'8031920168',mode,prismaPackage:pkg,sourcePins:pinRequiredFiles(pkg),provenancePins:[{path:provenance,sha256:sha(readFileSync(provenance))}],profiles:[{purpose:'web-auth',status:'missing'},{purpose:'analytics-reader',status:'missing'},base],...(mode==='synthetic'?{syntheticRoot:root}:{})};
 return {root,marker,provenance,envelope,close(){unlinkSync(marker);unlinkSync(provenance);rmdirSync(root);}};
}
const refused=run=>assert.throws(run,error=>error.message==='VERIFIED_INPUT_REFUSED');

test('credentials with reserved URL characters roundtrip without exposing or altering their value',()=>{
 const f=fixture();try {const profile=f.envelope.profiles[2],u=new URL(makePrismaUrl(profile));assert.ok(decodeURIComponent(u.password)===profile.password,'password roundtrip');assert.ok(decodeURIComponent(u.username)===profile.username,'username roundtrip');assert.equal(u.searchParams.get('connection_limit'),'1');assert.equal(u.searchParams.get('pool_timeout'),'5');assert.equal(u.searchParams.get('connect_timeout'),'3');assert.equal(u.searchParams.get('sslaccept'),'strict');assert.deepEqual(validateEnvelope(f.envelope).ready,['private-runtime']);}finally{f.close();}
});
test('missing profiles remain missing; empty held credentials refuse without replacement',()=>{
 const f=fixture();try{const e=f.envelope;e.profiles=e.profiles.map(p=>({purpose:p.purpose,status:'missing'}));const r=validateEnvelope(e);assert.equal(r.ready.length,0);assert.equal(r.missing.length,3);e.profiles[2]={...fixtureProfile(f),password:''};refused(()=>validateEnvelope(e));}finally{f.close();}
});
function fixtureProfile(f){const cert=realpathSync.native(resolve('certs/supabase-prod-ca-2021.pem'));const p={purpose:'private-runtime',status:'ready',role:'lh_verified_empty',username:'lh_verified_empty',password:'',host:'127.0.0.1',port:12345,database:'private_metadata_qa',binding:'b'.repeat(64),caFile:cert,approvedCaFile:cert,caSha256:sha(readFileSync(cert)),approvedCaSha256:sha(readFileSync(cert))};p.routeSha256=routeDigest(p);return p;}
test('validated source, provenance and certificate pins must still match immediately before dispatch',()=>{
 const f=fixture();try{const first=validateEnvelope(f.envelope);assert.equal(typeof first.digest,'string');writeFileSync(f.provenance,'changed synthetic metadata');refused(()=>validateEnvelope(f.envelope));}finally{f.close();}
});
test('explicit pooler namespace separates projects while auth and reader share one CRM route',()=>{
 const f=fixture('approved');try{
 const privateProfile=f.envelope.profiles[2];privateProfile.database='postgres';privateProfile.port=5432;privateProfile.routingNamespace='b'.repeat(20);privateProfile.username=privateProfile.role+'.'+privateProfile.routingNamespace;privateProfile.routeSha256=routeDigest(privateProfile);
 const auth={...privateProfile,purpose:'web-auth',role:'lh_verified_auth',routingNamespace:'a'.repeat(20),binding:'a'.repeat(64)};auth.username=auth.role+'.'+auth.routingNamespace;auth.routeSha256=routeDigest(auth);
 const reader={...auth,purpose:'analytics-reader',role:'lh_verified_reader'};reader.username=reader.role+'.'+reader.routingNamespace;reader.routeSha256=routeDigest(reader);
 assert.equal(auth.routeSha256,reader.routeSha256);assert.notEqual(auth.routeSha256,privateProfile.routeSha256);
 f.envelope.profiles=[auth,reader,privateProfile];assert.equal(validateEnvelope(f.envelope).ready.length,3);
 for(const field of ['routingNamespace','username']){const bad=structuredClone(f.envelope);bad.profiles[0][field]='wrong';bad.profiles[0].routeSha256=routeDigest(bad.profiles[0]);refused(()=>validateEnvelope(bad));}
 const guessed=structuredClone(f.envelope);delete guessed.profiles[0].routingNamespace;guessed.profiles[0].routeSha256=routeDigest(guessed.profiles[0]);refused(()=>validateEnvelope(guessed));
 }finally{f.close();}
});
test('physical same-target and private separation remain mandatory regardless of namespace',()=>{
 const f=fixture();try{const p=f.envelope.profiles[2];f.envelope.profiles[0]={...p,purpose:'web-auth',role:'lh_verified_auth',username:'lh_verified_auth'};refused(()=>validateEnvelope(f.envelope));}finally{f.close();}
});
test('old authorization, incomplete source pins and synthetic fault in approved mode refuse locally',()=>{
 const f=fixture();try{for(const modify of [e=>e.authorization='8027322151',e=>e.sourcePins=e.sourcePins.slice(1),e=>{e.mode='approved';delete e.syntheticRoot;e.profiles[2].host='pooler.synthetic.invalid';e.profiles[2].fault='crash';e.profiles[2].routeSha256=routeDigest(e.profiles[2]);}]){const e=structuredClone(f.envelope);modify(e);refused(()=>validateEnvelope(e));}}finally{f.close();}
});
test('changed payload cannot reuse a validated digest or load Prisma before an actual dispatch',()=>{
 const f=fixture();try{const digest=validateEnvelope(f.envelope).digest;f.envelope.profiles[2].password+='changed';const child=spawnSync(process.execPath,['scripts/security/mcp-verified-probe.mjs'],{input:JSON.stringify({phase:'execute',envelope:f.envelope,validatedDigest:digest,purpose:'private-runtime',dispatchUtc:new Date().toISOString()}),encoding:'utf8',timeout:10000,windowsHide:true});assert.equal(child.status,0);assert.equal(child.stderr,'');const result=JSON.parse(child.stdout);assert.equal(result.blocker,'DISPATCH_BINDING_REFUSED');assert.equal(result.connectionRequested,false);assert.equal(result.networkCalls,0);assert.equal(result.prismaLoaded,false);}finally{f.close();}
});

test('bounded acquisition adapter changes only acquisition wait and does not invent an entered callback',async()=>{
 let captured;
 const sourceError=Object.assign(new Error('synthetic acquisition refused'),{code:'P2024'});
 const realShape={$transaction:async(callback,options)=>{captured=options;throw sourceError;}};
 const observed=observedAcquisitionClient(realShape);
 let called=false;
 await assert.rejects(observed.client.$transaction(async()=>{called=true;},{maxWait:1000,timeout:5000}),error=>error===sourceError);
 assert.equal(captured.maxWait,5000);assert.equal(captured.timeout,5000);assert.equal(called,false);
 assert.equal(observed.telemetry.transactionCallbacksEntered,0);assert.equal(observed.telemetry.metadataQueriesIssued,0);assert.equal(observed.telemetry.statementsIssued,0);
 const legacy=observedAcquisitionClient(realShape,true);
 await assert.rejects(legacy.client.$transaction(async()=>{}, {maxWait:5000,timeout:5000}));assert.equal(captured.maxWait,1000);
});
test('legacy one-second latency fixture is synthetic-only and cannot downgrade an approved acquisition budget',()=>{
 const f=fixture();try{
  const profile=f.envelope.profiles[2];profile.fault='legacy-acquisition';assert.equal(validateEnvelope(f.envelope).ready.length,1);
  assert.equal(new URL(makePrismaUrl(profile)).searchParams.get('pool_timeout'),'1');
  const e=structuredClone(f.envelope);e.mode='approved';delete e.syntheticRoot;e.profiles[2].host='pooler.synthetic.invalid';e.profiles[2].routeSha256=routeDigest(e.profiles[2]);refused(()=>validateEnvelope(e));
  delete profile.fault;assert.equal(new URL(makePrismaUrl(profile)).searchParams.get('pool_timeout'),'5');
 }finally{f.close();}
});

test('the actual Prisma runtime library is required and a changed expected pin refuses without changing shared cache',()=>{
 const f=fixture();try{
  const require=createRequire(pathToFileURL(pkg));const library=realpathSync.native(require.resolve('@prisma/client/runtime/library.js'));
  const pin=f.envelope.sourcePins.find(p=>p.path===library);assert.ok(pin,'actual imported runtime library pin');
  assert.equal(pin.sha256,sha(readFileSync(library)));
  const missing=structuredClone(f.envelope);missing.sourcePins=missing.sourcePins.filter(p=>p.path!==library);refused(()=>validateEnvelope(missing));
  const mismatched=structuredClone(f.envelope);mismatched.sourcePins.find(p=>p.path===library).sha256='0'.repeat(64);refused(()=>validateEnvelope(mismatched));
  assert.equal(pin.sha256,sha(readFileSync(library)),'shared runtime untouched');
 }finally{f.close();}
});
