// New authorization8034198789 only. Validation never loads Prisma or opens sockets.
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compareCaCertificateSets } from './mcp-ca-certificate-set.mjs';
import { inspectOwnSession, ownMetadataSql, technicalRightsSql } from './mcp-qualified-own-session.mjs';

const AUTH = '8034198789';
export const PURPOSES = ['web-auth','analytics-reader','private-runtime'];
const root = dirname(fileURLToPath(import.meta.url));
export const REQUIRED_SOURCE_FILES = [
  fileURLToPath(import.meta.url),
  join(root, 'mcp-qualified-window.ps1'),
  join(root, 'mcp-qualified-own-session.mjs'),
  join(root, 'mcp-ca-certificate-set.mjs'),
  join(root, 'mcp-own-session-probe.mjs'),
];
const hex = /^[a-f0-9]{64}$/;
const sha = value => createHash('sha256').update(value).digest('hex');
const fail = code => { const error = Error('VERIFIED_INPUT_REFUSED'); error.safeCode = code; throw error; };
const exact = (value, required, optional=[]) => value && typeof value === 'object' && !Array.isArray(value)
  && required.every(key => Object.hasOwn(value,key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
function canonicalFile(path, max=134217728) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path)!==path || realpathSync.native(path)!==path) fail('FILE_PATH_REFUSED');
  const s = lstatSync(path); if(!s.isFile() || s.isSymbolicLink() || s.size>max) fail('FILE_PATH_REFUSED');
  return readFileSync(path);
}
function syntheticMarker(path) {
  if (typeof path!=='string' || !isAbsolute(path) || realpathSync.native(path)!==path) fail('SYNTHETIC_ROOT_REFUSED');
  for(let p=path;;p=dirname(p)) { const s=lstatSync(p);if(!s.isDirectory()||s.isSymbolicLink())fail('SYNTHETIC_ROOT_REFUSED');if(dirname(p)===p)break; }
  if(canonicalFile(join(path,'MCP_VERIFIED_SYNTHETIC_8034198789')).toString('utf8')!=='synthetic-only-8034198789-v1')fail('SYNTHETIC_ROOT_REFUSED');
}
function checkPins(pins) {
  if(!Array.isArray(pins)||pins.length>24)fail('FILE_PIN_REFUSED');
  const seen=new Set();
  for(const pin of pins) {
    if(!exact(pin,['path','sha256'])||typeof pin.sha256!=='string'||!hex.test(pin.sha256)||seen.has(pin.path))fail('FILE_PIN_REFUSED');
    seen.add(pin.path);if(sha(canonicalFile(pin.path))!==pin.sha256)fail('FILE_PIN_REFUSED');
  }
  return seen;
}
export function requiredDriverFiles(prismaPackage) {
  const require=createRequire(pathToFileURL(prismaPackage));
  const generated=require.resolve('.prisma/client/default');
  const generatedDir=dirname(generated);
  return [prismaPackage,require.resolve('@prisma/client/package.json'),require.resolve('@prisma/client'),require.resolve('@prisma/client/runtime/library.js'),generated,join(generatedDir,'index.js'),join(generatedDir,process.platform==='win32'?'query_engine-windows.dll.node':'libquery_engine-debian-openssl-3.0.x.so.node')].map(path=>realpathSync.native(path));
}
export function pinRequiredFiles(prismaPackage) {
  const files=[...REQUIRED_SOURCE_FILES.map(path=>realpathSync.native(path)),...requiredDriverFiles(prismaPackage)];
  return [...new Set(files)].map(path=>({path,sha256:sha(canonicalFile(path))}));
}
export function routeDigest(profile) { return sha([profile.host,String(profile.port),'/'+profile.database,...(profile.routingNamespace?['namespace:'+profile.routingNamespace]:[])].join('|'));  }
export function makePrismaUrl(profile) {
  const u=new URL('postgresql://placeholder.invalid');
  u.hostname=profile.host;u.port=String(profile.port);u.username=encodeURIComponent(profile.username);u.password=encodeURIComponent(profile.password);u.pathname='/'+profile.database;
  for(const [key,value] of Object.entries({sslmode:'require',sslaccept:'strict',sslcert:profile.caFile,connection_limit:'1',connect_timeout:'3',pool_timeout:profile.fault==='legacy-acquisition'?'1':'5',socket_timeout:'5'}))u.searchParams.set(key,value);
  if(decodeURIComponent(u.username)!==profile.username||decodeURIComponent(u.password)!==profile.password)fail('CREDENTIAL_ENCODING_REFUSED');
  return u.href;
}
export function validateEnvelope(envelope) {
  if(!exact(envelope,['version','authorization','mode','prismaPackage','sourcePins','provenancePins','profiles'],['syntheticRoot']))fail('ENVELOPE_SHAPE_REFUSED');
  if(envelope.version!==1||envelope.authorization!==AUTH||!['approved','synthetic'].includes(envelope.mode))fail('AUTHORIZATION_REFUSED');
  const synthetic=envelope.mode==='synthetic';
  if(synthetic)syntheticMarker(envelope.syntheticRoot);else if(Object.hasOwn(envelope,'syntheticRoot'))fail('AUTHORIZATION_REFUSED');
  const source=checkPins(envelope.sourcePins);for(const path of [...REQUIRED_SOURCE_FILES,...requiredDriverFiles(envelope.prismaPackage)])if(!source.has(realpathSync.native(path)))fail('SOURCE_PIN_INCOMPLETE');
  checkPins(envelope.provenancePins);
  const pkg=canonicalFile(envelope.prismaPackage,1048576);JSON.parse(pkg.toString('utf8'));
  const require=createRequire(pathToFileURL(envelope.prismaPackage));
  const clientPackage=require.resolve('@prisma/client/package.json');
  if(JSON.parse(canonicalFile(realpathSync.native(clientPackage),1048576).toString('utf8')).version!=='5.22.0')fail('DRIVER_VERSION_REFUSED');
  if(!Array.isArray(envelope.profiles)||envelope.profiles.length!==3)fail('PROFILE_SET_REFUSED');
  const seen=new Set(),ready=[],missing=[];
  for(const p of envelope.profiles) {
    if(!p||!PURPOSES.includes(p.purpose)||seen.has(p.purpose))fail('PROFILE_SET_REFUSED');seen.add(p.purpose);
    if(p.status==='missing') {if(!exact(p,['purpose','status']))fail('PROFILE_SHAPE_REFUSED');missing.push(p.purpose);continue;}
    if(!exact(p,['purpose','status','role','username','password','host','port','database','binding','routeSha256','caFile','approvedCaFile','caSha256','approvedCaSha256'],['fault','routingNamespace']))fail('PROFILE_SHAPE_REFUSED');
    if(p.status!=='ready'||!/^[_A-Za-z][_A-Za-z0-9]{0,62}$/.test(p.role)||typeof p.username!=='string'||!((!Object.hasOwn(p,'routingNamespace')&&p.username===p.role)||(typeof p.routingNamespace==='string'&&/^[a-z0-9]{20}$/.test(p.routingNamespace)&&p.username===p.role+'.'+p.routingNamespace))||p.username.length>128||typeof p.password!=='string'||p.password.length<16||p.password.length>1024||typeof p.host!=='string'||!Number.isInteger(p.port)||p.port<1||p.port>65535||!/^[_A-Za-z][_A-Za-z0-9]{0,62}$/.test(p.database)||!hex.test(p.binding)||p.routeSha256!==routeDigest(p))fail('PROFILE_BINDING_REFUSED');
    if(synthetic) {
      if(!['127.0.0.1','localhost'].includes(p.host)||p.port<=1024||p.port===5432||!/^lh_verified_[a-z0-9_]+$/.test(p.role)||!/^(?:(?:crm|private)_)?metadata_qa$/.test(p.database)||Object.hasOwn(p,'fault')&&!['timeout','crash','legacy-acquisition'].includes(p.fault))fail('SYNTHETIC_PROFILE_REFUSED');
    } else if(Object.hasOwn(p,'fault')||['127.0.0.1','localhost','::1'].includes(p.host)||! /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(p.host))fail('APPROVED_PROFILE_REFUSED');
    const ca=compareCaCertificateSets(canonicalFile(p.caFile,262144),canonicalFile(p.approvedCaFile,262144));
    if(!ca.derSetEqual||ca.actualFileSha256!==p.caSha256||ca.approvedFileSha256!==p.approvedCaSha256)fail('CA_PIN_REFUSED');
    makePrismaUrl(p);ready.push(p.purpose);
  }
  const auth=envelope.profiles.find(p=>p.purpose==='web-auth'&&p.status==='ready'),reader=envelope.profiles.find(p=>p.purpose==='analytics-reader'&&p.status==='ready'),priv=envelope.profiles.find(p=>p.purpose==='private-runtime'&&p.status==='ready');
  if(auth&&reader&&(auth.binding!==reader.binding||auth.routeSha256!==reader.routeSha256))fail('CRM_SAME_TARGET_REFUSED');
  if(priv&&[auth,reader].filter(Boolean).some(p=>p.binding===priv.binding||p.routeSha256===priv.routeSha256))fail('PRIVATE_SEPARATION_REFUSED');
  return {digest:sha(JSON.stringify(envelope)),ready,missing,sourceFilesChecked:envelope.sourcePins.length,provenanceFilesChecked:envelope.provenancePins.length};
}
export function observedAcquisitionClient(db, legacy=false) {
  const telemetry={maxWaitMs:legacy?1000:5000,connectTimeoutSeconds:3,poolTimeoutSeconds:legacy?1:5,transactionTimeoutMs:0,transactionCallbacksEntered:0,statementsIssued:0,statementsCompleted:0,queryStatementsIssued:0,queryStatementsCompleted:0,metadataQueriesIssued:0,metadataQueriesCompleted:0};
  const client={
    $transaction(callback,options) {
      telemetry.transactionTimeoutMs=options.timeout;
      return db.$transaction(async tx=>{
        telemetry.transactionCallbacksEntered++;
        const invoke=async(method,args)=>{
          telemetry.statementsIssued++;
          const query=method==='$queryRawUnsafe';
          const metadata=query&&(args[0]===ownMetadataSql||args[0]===technicalRightsSql||args[0].includes('FROM pg_catalog.pg_control_system() s CROSS JOIN pg_catalog.pg_database'));
          if(query)telemetry.queryStatementsIssued++;
          if(metadata)telemetry.metadataQueriesIssued++;
          const result=await tx[method](...args);
          telemetry.statementsCompleted++;
          if(query)telemetry.queryStatementsCompleted++;
          if(metadata)telemetry.metadataQueriesCompleted++;
          return result;
        };
        return callback({$executeRawUnsafe:(...args)=>invoke('$executeRawUnsafe',args),$queryRawUnsafe:(...args)=>invoke('$queryRawUnsafe',args)});
      },{...options,maxWait:telemetry.maxWaitMs});
    },
  };
  return {client,telemetry};
}
function acquisitionStage(telemetry) {
  if(!telemetry)return 'BEFORE_DRIVER_REQUEST';
  if(telemetry.transactionCallbacksEntered===0)return 'BEFORE_TRANSACTION_CALLBACK';
  if(telemetry.queryStatementsIssued>telemetry.queryStatementsCompleted)return 'QUERY_RESULT_NOT_COMPLETED';
  if(telemetry.metadataQueriesCompleted>0)return 'AFTER_METADATA_QUERY';
  return 'INSIDE_TRANSACTION_BEFORE_METADATA';
}
function installNoNetwork() {
  const require=createRequire(import.meta.url);const replacements=[];let calls=0;
  const deny=()=>{calls++;fail('DRY_RUN_NETWORK_REFUSED');};
  for(const [object,key] of [[require('node:net').Socket.prototype,'connect'],[require('node:tls'),'connect'],[require('node:dns'),'lookup'],[globalThis,'fetch']]) {replacements.push([object,key,object[key]]);object[key]=deny;}
  syncBuiltinESMExports();return {calls:()=>calls,restore(){for(const [o,k,v]of replacements)o[k]=v;syncBuiltinESMExports();}};
}
const safeCode=error=>typeof error?.safeCode==='string'?error.safeCode:'LOCAL_OR_DRIVER_REFUSED';
async function main() {
  let requested=false,guard,db,acquisition,purpose=null,phase='validate';
  try {
    let raw='';for await(const chunk of process.stdin){raw+=chunk;if(Buffer.byteLength(raw)>131072)fail('INPUT_SIZE_REFUSED');}
    const request=JSON.parse(raw);raw='';
    if(!exact(request,['phase','envelope'],['validatedDigest','purpose','dispatchUtc']))fail('REQUEST_SHAPE_REFUSED');
    phase=request.phase;if(!['validate','execute'].includes(phase))fail('REQUEST_SHAPE_REFUSED');
    guard=installNoNetwork();const valid=validateEnvelope(request.envelope);
    if(phase==='validate') {
      process.stdout.write(JSON.stringify({type:'validation',status:'PASS',...valid,networkCalls:guard.calls(),prismaLoaded:false})+'\n');return;
    }
    purpose=request.purpose;
    if(valid.digest!==request.validatedDigest||!valid.ready.includes(purpose)||!Number.isFinite(Date.parse(request.dispatchUtc))||Date.parse(request.dispatchUtc)>Date.now()+10000||Date.now()-Date.parse(request.dispatchUtc)>3600000)fail('DISPATCH_BINDING_REFUSED');
    // Repeat pin/certificate validation immediately before releasing the network fence.
    if(validateEnvelope(request.envelope).digest!==valid.digest)fail('DISPATCH_BINDING_REFUSED');
    const p=request.envelope.profiles.find(p=>p.purpose===purpose);const url=makePrismaUrl(p);
    guard.restore();guard=null;
    const require=createRequire(pathToFileURL(request.envelope.prismaPackage));const {PrismaClient}=require('@prisma/client');
    db=new PrismaClient({datasourceUrl:url,log:[]});acquisition=observedAcquisitionClient(db,p.fault==='legacy-acquisition');requested=true;
    process.stdout.write(JSON.stringify({type:'dispatch',purpose,connectionRequested:true})+'\n');
    let result;
    if(['timeout','crash'].includes(p.fault)) {
      await acquisition.client.$transaction(async tx=>{
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        await tx.$executeRawUnsafe("SET LOCAL statement_timeout='100ms'");
        if(p.fault==='crash'){await tx.$queryRawUnsafe("SELECT current_setting('transaction_read_only') AS readonly");process.exit(86);}
        await tx.$queryRawUnsafe('SELECT pg_catalog.pg_sleep(2)');
      },{maxWait:1000,timeout:3000});
      fail('SYNTHETIC_FAULT_NOT_OBSERVED');
    } else result=await inspectOwnSession(acquisition.client,{role:p.role,database:p.database,binding:p.binding,purpose:p.purpose});
    process.stdout.write(JSON.stringify({type:'result',purpose,connectionRequested:true,...result,acquisition:acquisition.telemetry})+'\n');
  } catch(error) {
    const rawCode=error?.code??error?.errorCode;const driverCode=typeof rawCode==='string'&&/^(?:P[0-9]{4}|[0-9A-Z]{5})$/.test(rawCode)?rawCode:null;
    const sqlstate=typeof error?.meta?.code==='string'&&/^[0-9A-Z]{5}$/.test(error.meta.code)?error.meta.code:null;
    const driverCategory=driverCode==='P2024'?'POOL_ACQUISITION_TIMEOUT':driverCode==='P2028'&&acquisition?.telemetry.transactionCallbacksEntered===0?'TRANSACTION_ACQUISITION_TIMEOUT':driverCode==='P1011'?'TLS_REFUSED':driverCode==='P1000'?'AUTHENTICATION_REFUSED':driverCode==='P1001'?'CONNECTION_REFUSED':driverCode==='P2010'&&sqlstate==='57014'?'QUERY_TIMEOUT':driverCode?'DRIVER_REFUSED':null;
    process.stdout.write(JSON.stringify({type:phase==='validate'?'validation':'result',purpose,status:phase==='validate'?'REFUSED':'UNKNOWN',blocker:safeCode(error),connectionRequested:requested,networkCalls:guard?.calls()??null,prismaLoaded:requested,driverCode,sqlstate,driverCategory,...(acquisition?{acquisition:acquisition.telemetry,acquisitionStage:acquisitionStage(acquisition.telemetry)}:{})})+'\n');
  } finally {guard?.restore();if(db)try{await db.$disconnect();}catch{}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
