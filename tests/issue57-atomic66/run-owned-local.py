"""Issue57 integrated atomic/split-role compatibility; a newly owned loopback PG cluster only.
No external network, provider calls, Production profile reads or persistent services.
Requires existing PostgreSQL/Node/dependencies; never installs or downloads them.
"""
import argparse,os,pathlib,json,socket,subprocess,tempfile,uuid,sys
p=argparse.ArgumentParser();p.add_argument('--postgres-bin',required=True);p.add_argument('--node',required=True);p.add_argument('--dependency-root',required=True);p.add_argument('--output-root',required=True)
a=p.parse_args();here=pathlib.Path(__file__).resolve().parent;source=here.parent.parent
base=pathlib.Path(a.output_root).resolve();base.mkdir(parents=True,exist_ok=True)
run=base/uuid.uuid4().hex;run.mkdir();owned=run/'OWNED_SYNTHETIC_ATOMIC66.txt';owned.write_text(str(run),encoding='utf8')
data=run/'data';pg=pathlib.Path(a.postgres_bin).resolve();node=str(pathlib.Path(a.node).resolve());deps=pathlib.Path(a.dependency_root).resolve()
for name in ['initdb.exe','pg_ctl.exe','createdb.exe','psql.exe']:
    if not (pg/name).is_file():raise RuntimeError('LOCAL_PG_BINARY_REQUIRED')
for root in [source,deps]:
    for name in ['.env','.env.local','.env.production','.env.production.local','prisma/.env']:
        if (root/name).exists():raise RuntimeError('ENVIRONMENT_FILE_REFUSED')
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
assert port>1024 and port!=5432
base_env={k:v for k,v in os.environ.items() if k.upper() in {'SYSTEMROOT','WINDIR','PATH','TEMP','TMP','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA'}}
base_env.update({'CHECKPOINT_DISABLE':'1','PRISMA_HIDE_UPDATE_MESSAGE':'1','NEXT_TELEMETRY_DISABLED':'1','NO_COLOR':'1'})
started=False;phase='new-owned-cluster';result={'event':'ISSUE57_ATOMIC66_OWNED_RUN','status':'REFUSED','productionConnections':0,'providerCalls':0,'networkScope':'new loopback cluster only'}
def command(exe,args,label,env=None,timeout=60):
    with (run/(label+'.stdout')).open('wb') as stdout,(run/(label+'.stderr')).open('wb') as stderr:
        completed=subprocess.run([str(exe),*map(str,args)],cwd=str(source),env=env or base_env,stdout=stdout,stderr=stderr,timeout=timeout)
    if completed.returncode:raise RuntimeError(label.upper()+'_REFUSED')
try:
    command(pg/'initdb.exe',['-D',data,'-U','c1_fixture_owner','-A','trust','--no-locale','--encoding=UTF8'],'initdb')
    # Only the fresh synthetic bootstrap owner uses trust. Both generated web
    # and worker logins, including the real CLI, must authenticate with SCRAM.
    (data/'pg_hba.conf').write_text('host all c1_fixture_owner 127.0.0.1/32 trust\nhost all all 127.0.0.1/32 scram-sha-256\n',encoding='ascii')
    with (data/'postgresql.conf').open('a',encoding='ascii') as f:f.write("\nlisten_addresses='127.0.0.1'\nport="+str(port)+"\nmax_connections=30\nlog_statement='none'\nlog_min_duration_statement=-1\n")
    started=True
    command(pg/'pg_ctl.exe',['-D',data,'-l',run/'server.log','-w','-t','20','start'],'start')
    command(pg/'createdb.exe',['-h','127.0.0.1','-p',port,'-U','c1_fixture_owner','deletion_qa'],'createdb')
    # Simulate the managed project's pre-existing Data API default ACLs before
    # applying the exact #66 migration; this is only our new owned cluster.
    defaults=';'.join('CREATE ROLE '+name+' NOLOGIN; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO '+name for name in ['anon','authenticated','service_role'])
    command(pg/'psql.exe',['-X','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U','c1_fixture_owner','-d','deletion_qa','-c',defaults],'managed-default-fixture')
    phase='exact-66-source-migrations'
    target='postgresql://c1_fixture_owner@127.0.0.1:'+str(port)+'/deletion_qa'
    env=base_env.copy();env['DATABASE_URL']=target
    command(node,[deps/'node_modules/prisma/build/index.js','migrate','deploy','--schema',source/'prisma/schema.prisma'],'migrate',env=env,timeout=120)
    phase='integrated-handler-worker-and-role-tests'
    env=base_env.copy();env.update({'ISSUE57_ATOMIC_QA':'owned-local-synthetic-only','ISSUE57_ATOMIC_QA_URL':target,'ISSUE57_ATOMIC_QA_DEPENDENCY_ROOT':str(deps),'ISSUE57_ATOMIC_QA_PSQL':str(pg/'psql.exe'),'ISSUE57_ATOMIC_QA_RESULT':str(run/'results.json')})
    command(node,[here/'integrated-atomic66.mjs'],'focused-tests',env=env,timeout=180)
    result=json.loads((run/'results.json').read_text(encoding='utf8'))
    result['restrictedLoginAuthentication']='SCRAM-SHA-256 in owned local cluster'
except Exception as error:
    result.update(phase=phase,safeCode=str(error) if str(error).endswith('_REFUSED') else type(error).__name__,rawErrorOutput=False)
finally:
    if started:
        try:
            assert owned.read_text(encoding='utf8')==str(run) and data.parent.resolve()==run.resolve()
            command(pg/'pg_ctl.exe',['-D',data,'-m','fast','-w','-t','20','stop'],'stop')
            result['ownedClusterStopped']=True
        except Exception:result['ownedClusterStopped']=False;result['status']='REFUSED'
    result['retainedOwnedFiles']=True
    (run/'sanitized-result.json').write_text(json.dumps(result,indent=2),encoding='utf8')
    (base/'LATEST_RUN.txt').write_text(str(run),encoding='utf8')
    print(json.dumps(result));sys.exit(0 if result.get('status')=='PASS' else 1)
