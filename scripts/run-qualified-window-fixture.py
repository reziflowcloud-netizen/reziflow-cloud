# NEW8034198789 complete Windows/Node/real-Prisma/local-TLS-PG proof only.
# No live profiles, old windows, external hosts, services or client records.
import argparse, ast, copy, hashlib, json, os, pathlib, secrets, socket, subprocess, sys, threading, time
from readonly_pilot_job import OwnedWindowsJob
parser=argparse.ArgumentParser();parser.add_argument('--root',required=True);parser.add_argument('--pg-bin',default=r'C:\Program Files\PostgreSQL\18\bin');parser.add_argument('--openssl',default=r'C:\Program Files\Git\usr\bin\openssl.exe')
a=parser.parse_args();assert os.name=='nt'
repo=pathlib.Path(__file__).resolve().parents[1];root=pathlib.Path(a.root)
assert root.is_absolute() and not root.exists() and root.parent.is_dir() and root.parent.resolve()==root.parent
assert all(not x.is_symlink() and not bool(getattr(x.lstat(),'st_file_attributes',0)&0x400) for x in [root.parent,*root.parent.parents])
assert not any(x.name in {'.env','.env.local','.env.production','.env.production.local','.env.development','.env.development.local'} for x in repo.iterdir())
# Only the accepted exclusive fresh-directory utility is reused, not an old window.
source=ast.parse((repo/'scripts/run-hosted-profile-fixture.py').read_text(encoding='utf-8'))
acl=next(ast.literal_eval(n.value) for n in source.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='acl_script' for t in n.targets))
env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME','COMSPEC'}}
def create_private_directory(path):
 assert path.is_absolute() and not path.exists() and path.parent.is_dir()
 subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',acl],env={**env,'LH_FIXTURE_ROOT':str(path)},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True,timeout=20)
 assert path.resolve()==path and path.is_dir() and not path.is_symlink() and not bool(getattr(path.lstat(),'st_file_attributes',0)&0x400)
create_private_directory(root)
assert root.resolve()==root
(root/'MCP_VERIFIED_SYNTHETIC_8034198789').write_text('synthetic-only-8034198789-v1',encoding='utf-8')
create_private_directory(root/'cases');owned_controls=set();provenance=root/'synthetic-provenance';provenance.write_text('owned artificial profile provenance',encoding='utf-8')
pg=pathlib.Path(a.pg_bin).resolve();exe=lambda n:str(pg/(n+'.exe'))
with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
assert port>1024 and port!=5432
owner_password=secrets.token_urlsafe(48);passwords={};steps=[];cases=[];observations=[];phase='prepare';status='REFUSED';started=False;cluster_stopped=False;all_jobs_stopped=True;proxy_job=None;proxy_child=None;proxy_stopped=True;begin=time.monotonic()
def sha(path):return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()
def run(name,args,input=None,extra=None,timeout=30,daemon=False):
 global phase
 phase=name
 result=subprocess.run(args,input=input,cwd=repo,env={**env,**(extra or {})},stdout=subprocess.DEVNULL if daemon else subprocess.PIPE,stderr=subprocess.DEVNULL if daemon else subprocess.PIPE,timeout=timeout)
 if not daemon:(root/(name+'.log')).write_bytes((result.stdout or b'')+(result.stderr or b''))
 if result.returncode!=0:raise RuntimeError('OWNED_FIXTURE_COMMAND_REFUSED')
 steps.append({'step':name,'status':'PASS'})
 return b'' if daemon else result.stdout

def psql(database,sql):return run('owner-technical-'+database,[exe('psql'),'-X','-v','ON_ERROR_STOP=1','-At'],input=sql.encode('utf-8'),extra={**pg_env,'PGDATABASE':database}).decode('utf-8').strip()
def source_pins():return json.loads(run('source-pins',['node','--input-type=module','-e',"import{pinRequiredFiles}from'./scripts/security/mcp-qualified-probe.mjs';import{resolve}from'node:path';console.log(JSON.stringify(pinRequiredFiles(resolve('package.json'))))"]))
def envelope(profiles):return {'version':1,'authorization':'8034198789','mode':'synthetic','syntheticRoot':str(root),'prismaPackage':str(repo/'package.json'),'sourcePins':source_pins(),'provenancePins':[{'path':str(provenance),'sha256':sha(provenance)}],'profiles':profiles}
def ready(purpose,db,role,ca='ca-crlf.crt',approved='ca.crt'):
 return {'purpose':purpose,'status':'ready','role':role,'username':role,'password':passwords[role],'host':'127.0.0.1','port':port,'database':db,'binding':bindings[db],'routeSha256':hashlib.sha256(('127.0.0.1|'+str(port)+'|/'+db).encode()).hexdigest(),'caFile':str(root/ca),'approvedCaFile':str(root/approved),'caSha256':sha(root/ca),'approvedCaSha256':sha(root/approved)}
def missing(purpose):return {'purpose':purpose,'status':'missing'}
def run_wrapper(name,payload,validate=False,raw=None,control=None):
 global phase,all_jobs_stopped
 phase=name;control=control or root/'cases'/name
 if not control.exists():
  create_private_directory(control);owned_controls.add(str(control))
 else:assert str(control) in owned_controls,'UNKNOWN_EXISTING_CONTROL_REFUSED'
 args=['pwsh','-NoProfile','-NonInteractive','-File',str(repo/'scripts/security/mcp-qualified-window.ps1'),'-ControlRoot',str(control)]
 if validate:args.append('-ValidateOnly')
 job=OwnedWindowsJob();child=None;chunks=[[],[]];overflow=[False];threads=[]
 def collect(stream,index):
  length=0
  try:
   while True:
    data=stream.read(4096)
    if not data:break
    length+=len(data)
    if length<=131072:chunks[index].append(data)
    else:overflow[0]=True
  except OSError:pass
 try:
  child=subprocess.Popen(args,cwd=repo,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,close_fds=True);job.assign(child)
  for i,s in enumerate([child.stdout,child.stderr]):
   t=threading.Thread(target=collect,args=(s,i),daemon=True);t.start();threads.append(t)
  data=raw if raw is not None else json.dumps(payload,ensure_ascii=False).encode('utf-8')
  child.stdin.write(data);child.stdin.close();child.wait(timeout=100)
 finally:
  stopped=job.stop();all_jobs_stopped=all_jobs_stopped and stopped
  if child and child.poll() is None:child.kill();child.wait(timeout=5)
  for t in threads:t.join(timeout=2)
 assert all_jobs_stopped and not any(t.is_alive() for t in threads) and not overflow[0]
 stdout=b''.join(chunks[0]).decode('utf-8',errors='replace');stderr=b''.join(chunks[1]).decode('utf-8',errors='replace')
 for value in [owner_password,*passwords.values()]:assert value not in stdout and value not in stderr,'SYNTHETIC_SECRET_REDACTION_REFUSED'
 for value in passwords:assert value not in stdout,'SYNTHETIC_ROLE_REDACTION_REFUSED'
 (root/(name+'-stdout.log')).write_text(stdout,encoding='utf-8');(root/(name+'-stderr.log')).write_text(stderr,encoding='utf-8')
 assert child.returncode==0,'WRAPPER_EXIT_REFUSED'
 parsed=json.loads(stdout.strip().lstrip('\ufeff'));observations.append({'case':name,'driverConnectionRequests':parsed.get('actualConnectionRequests',0)});return parsed,control

def record(name,result,checks):
 if not checks:
  # Closed labels/counts only: never print a raw wrapper object, paths or values.
  statuses={'PASS','STOP','UNKNOWN','REFUSED','LOCAL_PREFLIGHT_PASS','PASS_OWN_METADATA_ONLY','PARTIAL_OR_UNKNOWN'}
  phases={'local-preflight','validated-zero-network','external-window-closed'}
  blockers={'CONTROL_OWNER_REFUSED','CONTROL_ACL_REFUSED','CONTROL_ROOT_REFUSED','VALIDATION_CHILD_REFUSED','VALIDATION_REFUSED','LOCAL_OR_CHILD_REFUSED','DISPATCH_FILE_PIN_REFUSED','DISPATCH_CA_PIN_REFUSED','NODE_START_REFUSED','NODE_OUTPUT_UNCERTAIN','OWN_NODE_JOB_NOT_STOPPED','NODE_OUTPUT_SIZE_REFUSED','NODE_OUTPUT_SHAPE_REFUSED','EXECUTE_RECEIPT_SHAPE_REFUSED','EXISTING_NEW_WINDOW_DO_NOT_REPLAY','NO_APPROVED_READY_PROFILE','FILE_PATH_REFUSED','FILE_PIN_REFUSED','SOURCE_PIN_INCOMPLETE','DRIVER_VERSION_REFUSED','PROFILE_SET_REFUSED','PROFILE_SHAPE_REFUSED','PROFILE_BINDING_REFUSED','CA_PIN_REFUSED','ENVELOPE_SHAPE_REFUSED','AUTHORIZATION_REFUSED','LOCAL_OR_DRIVER_REFUSED','DISPATCH_BINDING_REFUSED'}
  count=lambda v:v if type(v) is int and 0<=v<=128 else None
  validation=result.get('validation',{})
  diagnostic={'case':name,'status':'REFUSED','reportedStatus':result.get('status') if result.get('status') in statuses else 'UNCLASSIFIED','phase':result.get('phase') if result.get('phase') in phases else 'UNCLASSIFIED','blocker':result.get('blocker') if result.get('blocker') in blockers else 'UNCLASSIFIED','windowStarted':result.get('externalWindowStarted') is True,'driverConnectionRequests':count(result.get('actualConnectionRequests')),'ownedNodeJobsStopped':result.get('ownedNodeJobsStopped') is True,'validationStatus':validation.get('status') if validation.get('status') in statuses else None,'validationBlocker':validation.get('blocker') if validation.get('blocker') in blockers else None,'sourceFilesChecked':count(validation.get('sourceFilesChecked')),'validationNetworkCalls':count(validation.get('networkCalls')),'validationPrismaLoaded':validation.get('prismaLoaded') is True}
  print(json.dumps(diagnostic),flush=True)
 assert checks,'VERIFIED_WINDOW_ASSERTION_REFUSED'
 cases.append({'case':name,'status':'PASS','windowStarted':result.get('externalWindowStarted'),'driverConnectionRequests':result.get('actualConnectionRequests',0),'reportedStatus':result.get('status')})
 print(json.dumps({'case':name,'status':'PASS'}),flush=True)
try:
 openssl=str(pathlib.Path(a.openssl).resolve())
 for stem,cn in [('ca','Fresh artificial metadata CA'),('wrong-ca','Unrelated artificial metadata CA')]:run('fresh-'+stem,[openssl,'req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+cn,'-keyout',str(root/(stem+'.key')),'-out',str(root/(stem+'.crt'))])
 run('fresh-server',[openssl,'req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Artificial metadata loopback','-keyout',str(root/'server.key'),'-out',str(root/'server.csr')])
 (root/'extensions').write_text('subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n',encoding='utf-8')
 run('sign-server',[openssl,'x509','-req','-in',str(root/'server.csr'),'-CA',str(root/'ca.crt'),'-CAkey',str(root/'ca.key'),'-CAcreateserial','-days','1','-extfile',str(root/'extensions'),'-out',str(root/'server.crt')])
 text=(root/'ca.crt').read_text(encoding='utf-8').replace('\r\n','\n');(root/'ca-crlf.crt').write_bytes(text.replace('\n','\r\n').encode());(root/'ca-bom.crt').write_bytes(b'\xef\xbb\xbf'+text.encode())
 pw=root/'owner-password';pw.write_text(owner_password,encoding='utf-8');data=root/'data'
 run('initdb',[exe('initdb'),'-D',str(data),'-U','synthetic','--pwfile='+str(pw),'-A','scram-sha-256','--no-locale','--encoding=UTF8','--no-sync'],timeout=60);pw.unlink()
 (data/'pg_hba.conf').write_text('hostssl all all 127.0.0.1/32 scram-sha-256\nhostssl all all ::1/128 scram-sha-256\nhostnossl all all 127.0.0.1/32 reject\nhostnossl all all ::1/128 reject\n',encoding='utf-8')
 path=lambda p:str(p).replace('\\','/').replace("'","''")
 with (data/'postgresql.conf').open('a',encoding='utf-8') as file:file.write(f"\nlisten_addresses='127.0.0.1,::1'\nport={port}\nssl=on\nssl_cert_file='{path(root/'server.crt')}'\nssl_key_file='{path(root/'server.key')}'\nmax_connections=30\nlog_statement='none'\nlog_min_error_statement=panic\nlog_parameter_max_length_on_error=0\n")
 started=True;run('pg-start',[exe('pg_ctl'),'-D',str(data),'-l',str(root/'postgres.log'),'-w','-t','20','start'],daemon=True)
 pg_env={'PGHOST':'127.0.0.1','PGPORT':str(port),'PGUSER':'synthetic','PGPASSWORD':owner_password,'PGDATABASE':'postgres','PGSSLMODE':'verify-full','PGSSLROOTCERT':str(root/'ca.crt'),'PGCONNECT_TIMEOUT':'3','PGCLIENTENCODING':'UTF8'}
 for database in ['crm_metadata_qa','private_metadata_qa']:run('create-'+database,[exe('createdb'),database],extra=pg_env)
 roles={purpose:'lh_verified_'+purpose.replace('-','_')+'_'+secrets.token_hex(4) for purpose in ['web-auth','analytics-reader','private-runtime']}
 for purpose,role in roles.items():
  passwords[role]=secrets.token_urlsafe(32)+'''@:/?#%+&=;[]\\!"'é'''
  escaped=passwords[role].replace("'","''")
  psql('postgres',f'''CREATE ROLE "{role}" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD '{escaped}';''')
  db='private_metadata_qa' if purpose=='private-runtime' else 'crm_metadata_qa';psql(db,f'''GRANT CONNECT ON DATABASE "{db}" TO "{role}";GRANT EXECUTE ON FUNCTION pg_catalog.pg_control_system() TO "{role}";''')
 bindings={db:psql(db,"SELECT encode(sha256(convert_to(s.system_identifier::text||':'||d.oid::text,'UTF8')),'hex') FROM pg_catalog.pg_control_system() s CROSS JOIN pg_catalog.pg_database d WHERE d.datname=current_database();") for db in ['crm_metadata_qa','private_metadata_qa']}
 assert all(len(x)==64 for x in bindings.values()) and len(set(bindings.values()))==2
 base_profiles=[ready('web-auth','crm_metadata_qa',roles['web-auth']),ready('analytics-reader','crm_metadata_qa',roles['analytics-reader']),ready('private-runtime','private_metadata_qa',roles['private-runtime'])]
 payload=envelope(base_profiles)
 r,c=run_wrapper('full-zero-network-preflight',payload,True);record('full-zero-network-preflight',r,r['status']=='LOCAL_PREFLIGHT_PASS' and not r['externalWindowStarted'] and r['validation']['networkCalls']==0 and r['validation']['prismaLoaded'] is False and not (c/'metadata-8034198789.intent.json').exists())
 r,c=run_wrapper('actual-three-role-prisma-metadata',payload);record('actual-three-role-prisma-metadata',r,r['status']=='PASS_OWN_METADATA_ONLY' and r['actualConnectionRequests']==3 and all(x['physicalBinding']=='PASS' and x['backendTls'] and x['identityMatches'] and x['readOnly'] and x['narrowRole'] for x in r['profiles']))
 old=sha(c/'metadata-8034198789.result.json');r,_=run_wrapper('same-case-no-replay',payload,control=c);record('same-case-no-replay',r,r['status']=='REFUSED' and r['blocker']=='EXISTING_NEW_WINDOW_DO_NOT_REPLAY' and not r['externalWindowStarted'] and sha(c/'metadata-8034198789.result.json')==old)
 for kind in ['ca.crt','ca-bom.crt']:
  profiles=[missing('web-auth'),missing('analytics-reader'),ready('private-runtime','private_metadata_qa',roles['private-runtime'],ca=kind)];r,c=run_wrapper('actual-'+kind.replace('.','-'),envelope(profiles));record('actual-'+kind,r,r['actualConnectionRequests']==1 and next(x for x in r['profiles'] if x['purpose']=='private-runtime')['status']=='PASS')
 profiles=[missing(p) for p in roles];r,c=run_wrapper('all-profiles-missing',envelope(profiles));record('all-profiles-missing',r,r['status']=='UNKNOWN' and r['actualConnectionRequests']==0 and not r['externalWindowStarted'] and not (c/'metadata-8034198789.intent.json').exists())
 bad=copy.deepcopy(payload);bad['profiles'][0]['password']='';r,c=run_wrapper('empty-held-password',bad);record('empty-held-password',r,r['status']=='REFUSED' and not r['externalWindowStarted'] and not (c/'metadata-8034198789.intent.json').exists())
 r,c=run_wrapper('empty-stdin',None,raw=b'');record('empty-stdin',r,r['status']=='REFUSED' and not r['externalWindowStarted'] and not (c/'metadata-8034198789.intent.json').exists())
 profiles=[missing('web-auth'),missing('analytics-reader'),ready('private-runtime','private_metadata_qa',roles['private-runtime'],ca='wrong-ca.crt',approved='wrong-ca.crt')];r,c=run_wrapper('actual-native-wrong-ca',envelope(profiles));record('actual-native-wrong-ca',r,r['actualConnectionRequests']==1 and next(x for x in r['profiles'] if x['purpose']=='private-runtime')['driverCategory']=='TLS_REFUSED')
 profiles=[missing('web-auth'),missing('analytics-reader'),ready('private-runtime','private_metadata_qa',roles['private-runtime'])];profiles[2]['host']='localhost';profiles[2]['routeSha256']=hashlib.sha256(('localhost|'+str(port)+'|/private_metadata_qa').encode()).hexdigest();r,c=run_wrapper('actual-native-hostname-refusal',envelope(profiles));record('actual-native-hostname-refusal',r,r['actualConnectionRequests']==1 and next(x for x in r['profiles'] if x['purpose']=='private-runtime')['driverCategory']=='TLS_REFUSED')
 for fault in ['timeout','crash']:
  profiles=[missing('web-auth'),missing('analytics-reader'),ready('private-runtime','private_metadata_qa',roles['private-runtime'])];profiles[2]['fault']=fault;r,c=run_wrapper('actual-'+fault,envelope(profiles));record('actual-'+fault,r,r['actualConnectionRequests']==1 and next(x for x in r['profiles'] if x['purpose']=='private-runtime')['status']=='UNKNOWN' and r['ownedNodeJobsStopped'])
 profiles=copy.deepcopy(base_profiles);profiles[0]['binding']='0'*64;profiles[1]['binding']='0'*64;r,c=run_wrapper('actual-target-mismatch-safe-stop',envelope(profiles));record('actual-target-mismatch-safe-stop',r,r['actualConnectionRequests']==1 and r['profiles'][0]['status']=='STOP' and all(x['blocker']=='NOT_ATTEMPTED_AFTER_SAFE_STOP' for x in r['profiles'][1:]))
 # A raw TCP delay does not terminate TLS or alter CA/hostname validation.
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));proxy_port=sock.getsockname()[1]
 assert proxy_port>1024 and proxy_port not in [5432,port]
 proxy_job=OwnedWindowsJob();proxy_log=(root/'delay-proxy.log').open('wb')
 try:
  proxy_child=subprocess.Popen(['node',str(repo/'tests/fixtures/mcp-qualified-delay-proxy.mjs'),str(root),str(port),str(proxy_port),'1500'],cwd=repo,env=env,stdin=subprocess.DEVNULL,stdout=proxy_log,stderr=subprocess.STDOUT,close_fds=True);proxy_job.assign(proxy_child)
 finally:proxy_log.close()
 ready_file=root/'delay-proxy-ready.json';deadline=time.monotonic()+10
 while not ready_file.exists() and time.monotonic()<deadline:
  assert proxy_child.poll() is None,'OWNED_DELAY_PROXY_EXIT_REFUSED'
  time.sleep(.05)
 assert ready_file.exists() and json.loads(ready_file.read_text(encoding='utf-8'))=={'ready':True,'port':proxy_port,'target':port,'delayMs':1500}
 for legacy in [True,False]:
  profiles=[missing('web-auth'),missing('analytics-reader'),ready('private-runtime','private_metadata_qa',roles['private-runtime'])]
  p=profiles[2];p['port']=proxy_port;p['routeSha256']=hashlib.sha256(('127.0.0.1|'+str(proxy_port)+'|/private_metadata_qa').encode()).hexdigest()
  if legacy:p['fault']='legacy-acquisition'
  label='actual-delayed-legacy-acquisition' if legacy else 'actual-delayed-bounded-acquisition'
  r,c=run_wrapper(label,envelope(profiles));actual=next(x for x in r['profiles'] if x['purpose']=='private-runtime')
  if legacy:
   record(label,r,r['actualConnectionRequests']==1 and actual['driverCode']=='P2024' and actual['acquisitionStage']=='BEFORE_TRANSACTION_CALLBACK' and actual['acquisition']['transactionCallbacksEntered']==0 and actual['acquisition']['metadataQueriesIssued']==0 and actual['acquisition']['statementsIssued']==0)
  else:
   record(label,r,r['actualConnectionRequests']==1 and actual['status']=='PASS' and actual['backendTls'] and actual['physicalBinding']=='PASS' and actual['acquisition']['poolTimeoutSeconds']==5 and actual['acquisition']['maxWaitMs']==5000 and actual['acquisition']['transactionCallbacksEntered']==1 and actual['acquisition']['metadataQueriesCompleted']==3 and actual['technicalRights']['availableAggregateHeadroom']=='UNKNOWN')
 assert proxy_job.stop();proxy_job=None;proxy_stopped=True
 if proxy_child.poll() is None:proxy_child.wait(timeout=5)
 assert psql('postgres',"SELECT count(*) FROM pg_stat_activity WHERE usename LIKE 'lh_verified_%';")=='0';status='PASS'
except Exception as error:print(json.dumps({'status':'REFUSED','phase':phase,'errorClass':type(error).__name__,'rawOutput':False}),flush=True)
finally:
 if proxy_job:
  proxy_stopped=proxy_job.stop();proxy_job=None
  if proxy_child and proxy_child.poll() is None:proxy_child.wait(timeout=5)
 if started:
  try:
   lines=(data/'postmaster.pid').read_text(encoding='utf-8').splitlines();assert pathlib.Path(lines[1]).resolve()==data.resolve() and int(lines[3])==port
   verify="$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$env:LH_PG_PID);if(-not $p -or $p.ExecutablePath -ne $env:LH_PG_EXE -or -not $p.CommandLine.Replace([char]92,[char]47).ToLowerInvariant().Contains($env:LH_PG_DATA.Replace([char]92,[char]47).ToLowerInvariant()) -or [Math]::Abs(([DateTimeOffset]$p.CreationDate.ToUniversalTime()).ToUnixTimeSeconds()-[double]$env:LH_PG_START) -gt 5){exit 8}"
   subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',verify],env={**env,'LH_PG_PID':lines[0],'LH_PG_EXE':exe('postgres'),'LH_PG_DATA':str(data),'LH_PG_START':lines[2]},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True,timeout=10)
   run('pg-stop',[exe('pg_ctl'),'-D',str(data),'-m','fast','-w','-t','45','stop'],timeout=50,daemon=True);cluster_stopped=not (data/'postmaster.pid').exists()
  except Exception:pass
 result={'status':'PASS' if status=='PASS' and cluster_stopped and all_jobs_stopped and proxy_stopped else 'REFUSED','phase':phase,'cases':cases,'steps':steps,'clusterStopped':cluster_stopped,'ownedJobsStopped':all_jobs_stopped,'ownedDelayProxyStopped':proxy_stopped,'freshSyntheticOnly':True,'realPrismaUsed':sum(x['driverConnectionRequests'] for x in observations)>0,'driverConnectionRequestsObserved':sum(x['driverConnectionRequests'] for x in observations),'externalCalls':0,'oldWindowsTouched':False,'protectedLiveProfilesRead':False,'storageDeliveries':0,'elapsedSeconds':round(time.monotonic()-begin,3)}
 (root/'sanitized-result.json').write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result),flush=True)
 sys.exit(0 if result['status']=='PASS' else 1)
