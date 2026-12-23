"""Fresh local synthetic schema55/strict-TLS integration; no providers or Runner.

Run from the repository after npm ci/prisma generate/Next build. Supply an absent
absolute --root on a private local volume. PostgreSQL tools and openssl must exist.
Only this newly marked root is ever started/stopped. No recursive deletion.
"""
import argparse, hashlib, json, os, pathlib, secrets, socket, subprocess, sys, time, threading
from urllib.parse import quote, urlencode
from readonly_pilot_job import OwnedWindowsJob

p=argparse.ArgumentParser()
p.add_argument('--root',required=True)
p.add_argument('--pg-bin',required=True)
p.add_argument('--openssl',required=True)
p.add_argument('--https',action='store_true')
a=p.parse_args()
assert os.name=='nt','WINDOWS_LOCAL_FIXTURE_REQUIRED'
repo=pathlib.Path(__file__).resolve().parents[1]
assert not any(x.name in {'.env','.env.local','.env.production','.env.production.local','.env.development','.env.development.local','.env.test','.env.test.local'} for x in repo.iterdir()),'UNEXPECTED_DOTENV_FILE_REFUSED'
root=pathlib.Path(a.root)
assert root.is_absolute() and not root.exists() and root.parent.is_dir()
assert not any(x.is_symlink() or bool(getattr(x.lstat(),'st_file_attributes',0) & 0x400) for x in [root.parent,*root.parent.parents])
assert root.parent.resolve()==root.parent
pg=pathlib.Path(a.pg_bin).resolve()
exe=lambda name:str(pg/(name+('.exe' if os.name=='nt' else '')))
env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','USERPROFILE','APPDATA','COMSPEC','HOME'}}
env.update({'NEXT_TELEMETRY_DISABLED':'1','DATABASE_URL':'postgresql://synthetic@127.0.0.1:1/never_connect','MCP_STRICT_TLS_FIXTURE':str(root)})
root.mkdir()
if os.name=='nt':
    # Access-only ACL update; no owner/audit mutation or elevation.
    acl_script="$ErrorActionPreference='Stop'; $r=$env:LH_FIXTURE_ROOT; $u=[Security.Principal.WindowsIdentity]::GetCurrent().User; $d=[IO.DirectoryInfo]::new($r); $o=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Owner); if($o.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $u.Value){exit 8}; $a=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Access); $a.SetAccessRuleProtection($true,$false); foreach($x in @($a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))){$a.RemoveAccessRuleSpecific($x)}; $a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($u,'FullControl','ContainerInherit,ObjectInherit','None','Allow')); [IO.FileSystemAclExtensions]::SetAccessControl($d,$a); $b=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Access); $q=@($b.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])); if(-not $b.AreAccessRulesProtected -or $q.Count -ne 1 -or $q[0].IdentityReference.Value -ne $u.Value -or $q[0].FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $q[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow){exit 9}"
    subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',acl_script],env={**env,'LH_FIXTURE_ROOT':str(root)},check=True,timeout=20,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
else:root.chmod(0o700)
(root/'OWNED_SYNTHETIC_TEST.txt').write_text('readonly-pilot-8009095144',encoding='utf-8')
data=root/'data'
with socket.socket() as s:
    s.bind(('127.0.0.1',0));port=s.getsockname()[1]
assert port>1024 and port!=5432
password=secrets.token_urlsafe(48)
pw=root/'init-password';pw.write_text(password,encoding='utf-8')
steps=[];started=False;phase='initial';status='REFUSED';begin=time.monotonic();job_stopped=True

def run(label,args,timeout=90,cwd=repo,extra=None,input=None,cleanup=False):
    global phase,job_stopped
    phase=label
    assert cleanup or time.monotonic()-begin<1650,'FIXTURE_WINDOW_EXPIRED'
    limit=timeout if cleanup else min(timeout,max(1,1650-(time.monotonic()-begin)))
    # pg_ctl gets no pipe at all. The server has its own statement-free log.
    # Other tools have bounded in-memory readers; daemon pipe EOF is never awaited.
    daemon_control=label in {'pg-start','pg-stop'}
    job=OwnedWindowsJob() if label=='actual-next-pilot' else None
    child_env={**env,**(extra or {})}
    if job:child_env['MCP_OWNED_JOB_READY_FILE']=str(root/'owned-job-ready')
    chunks=[];size=[0];overflow=[False];reader=None;child=None;timed_out=False;execution_error=False
    def collect():
        try:
            while True:
                part=child.stdout.read(8192)
                if not part:break
                size[0]+=len(part)
                if size[0]<=1048576:chunks.append(part)
                else:overflow[0]=True
        except OSError:pass
    try:
        child=subprocess.Popen(args,cwd=cwd,env=child_env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL if daemon_control else subprocess.PIPE,stderr=subprocess.STDOUT,close_fds=True)
        if job:
            job.assign(child)
            with (root/'owned-job-ready').open('x',encoding='utf-8') as ready:
                ready.write('assigned');ready.flush();os.fsync(ready.fileno())
        if not daemon_control:
            reader=threading.Thread(target=collect,daemon=True);reader.start()
        try:child.wait(timeout=limit)
        except subprocess.TimeoutExpired:
            timed_out=True;child.kill();child.wait(timeout=5)
    except Exception:
        execution_error=True
        if child and child.poll() is None:
            try:child.kill();child.wait(timeout=5)
            except Exception:pass
    finally:
        if job:job_stopped=job.stop()
        if reader:reader.join(timeout=2)
    complete=not reader or not reader.is_alive()
    captured=b''.join(chunks).decode('utf8',errors='replace').replace(password,'[DISPOSABLE_PASSWORD_REDACTED]')
    (root/(label+'.log')).write_text(captured,encoding='utf8')
    exit_code=child.returncode if child else None
    ok=exit_code==0 and not execution_error and not timed_out and complete and not overflow[0] and job_stopped
    steps.append({'name':label,'exit':exit_code,'timedOut':timed_out,'outputReaderComplete':complete,'outputOverflow':overflow[0],**({'ownedProcessJobStopped':job_stopped} if job else {})})
    print(json.dumps({'step':label,'status':'PASS' if ok else 'REFUSED'}),flush=True)
    if not ok:raise RuntimeError('LOCAL_FIXTURE_STEP_REFUSED')

try:
    openssl=str(pathlib.Path(a.openssl).resolve())
    run('fresh-ca',[openssl,'req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Disposable synthetic pilot CA','-keyout',str(root/'ca.key'),'-out',str(root/'ca.crt')])
    run('fresh-untrusted-ca',[openssl,'req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Untrusted synthetic CA','-keyout',str(root/'wrong-ca.key'),'-out',str(root/'wrong-ca.crt')])
    run('fresh-server-key',[openssl,'req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=Disposable synthetic loopback','-keyout',str(root/'server.key'),'-out',str(root/'server.csr')])
    (root/'extensions').write_text('subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n',encoding='utf-8')
    run('sign-loopback',[openssl,'x509','-req','-in',str(root/'server.csr'),'-CA',str(root/'ca.crt'),'-CAkey',str(root/'ca.key'),'-CAcreateserial','-days','1','-extfile',str(root/'extensions'),'-out',str(root/'server.crt')])
    run('initdb',[exe('initdb'),'-D',str(data),'-U','synthetic','--pwfile='+str(pw),'-A','scram-sha-256','--no-locale','--encoding=UTF8','--no-sync'],90,root)
    pw.unlink()
    (data/'pg_hba.conf').write_text('hostssl all all 127.0.0.1/32 scram-sha-256\nhostnossl all all 127.0.0.1/32 reject\n',encoding='utf-8')
    pgpath=lambda value:str(value).replace('\\','/').replace("'","''")
    with (data/'postgresql.conf').open('a',encoding='utf-8') as f:
        f.write(f"\nlisten_addresses='127.0.0.1'\nport={port}\nssl=on\nssl_cert_file='{pgpath(root/'server.crt')}'\nssl_key_file='{pgpath(root/'server.key')}'\nmax_connections=30\ntimezone='UTC'\nlog_statement='none'\nlog_min_error_statement=panic\nlog_parameter_max_length_on_error=0\n")
    started=True
    run('pg-start',[exe('pg_ctl'),'-D',str(data),'-l',str(root/'server.log'),'-w','-t','20','start'],30,root)
    libpq={'PGHOST':'127.0.0.1','PGPORT':str(port),'PGUSER':'synthetic','PGPASSWORD':password,'PGDATABASE':'postgres','PGSSLMODE':'verify-full','PGSSLROOTCERT':str(root/'ca.crt'),'PGCONNECT_TIMEOUT':'3'}
    run('strict-tls-ready',[exe('psql'),'-X','-v','ON_ERROR_STOP=1','-Atc',"SELECT ssl AND version IN ('TLSv1.2','TLSv1.3') AND current_setting('fsync')='on' AND current_setting('synchronous_commit')='on' AND current_setting('TimeZone')='UTC' FROM pg_stat_ssl WHERE pid=pg_backend_pid()"],20,root,libpq)
    assert (root/'strict-tls-ready.log').read_text(encoding='utf-8').strip()=='t'
    # libpq uses hostaddr for the socket and host for certificate identity, so
    # this has no DNS/external connection and independently tests hostname refusal.
    for label,delta in [('untrusted-ca',{'PGSSLROOTCERT':str(root/'wrong-ca.crt')}),('wrong-hostname',{'PGHOST':'wrong-host.synthetic.invalid','PGHOSTADDR':'127.0.0.1'})]:
        phase=label
        with (root/(label+'.log')).open('wb') as out:
            refusal=subprocess.run([exe('psql'),'-X','-Atc','SELECT 1'],env={**env,**libpq,**delta},stdout=out,stderr=subprocess.STDOUT,timeout=10)
        assert refusal.returncode!=0
        text=(root/(label+'.log')).read_text(encoding='utf-8',errors='replace').lower()
        assert 'certificate' in text and ('verify failed' in text or 'does not match' in text)
        steps.append({'name':label,'exit':refusal.returncode,'expectedRefusal':True})
        print(json.dumps({'step':label,'status':'EXPECTED_REFUSAL'}),flush=True)
    run('create-db',[exe('createdb'),'analytics_qa'],20,root,libpq)
    params=urlencode({'sslmode':'require','sslaccept':'strict','sslcert':str(root/'ca.crt'),'connection_limit':'2','connect_timeout':'5','pool_timeout':'5','socket_timeout':'5'})
    url=f'postgresql://synthetic:{quote(password)}@127.0.0.1:{port}/analytics_qa?{params}'
    env['ANALYTICS_QA_URL']=url
    env['NODE_EXTRA_CA_CERTS']=str(root/'ca.crt')
    if a.https:env['MCP_FIXTURE_HTTPS']='true'
    run('schema55-migrate',['node','node_modules/prisma/build/index.js','migrate','deploy'],240,repo,{'DATABASE_URL':url})
    run('actual-next-pilot',['node','tests/run-isolated-pilot-integration.mjs'],600)
    status='PASS'
except Exception as error:
    print(json.dumps({'status':'REFUSED','phase':phase,'errorClass':type(error).__name__,'rawOutput':False}),flush=True)
finally:
    work_phase=phase
    stopped=False
    if pw.exists():pw.unlink()
    child_stopped=job_stopped
    child_record=root/'owned-next-process.json'
    if child_record.exists():
        try:
            child=json.loads(child_record.read_text(encoding='utf-8'))
            assert child['repo']==str(repo) and isinstance(child['pid'],int) and child['pid']>0
            if child.get('active'):
                script="$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$env:LH_OWNED_PID); if($p){$ms=([DateTimeOffset]$p.CreationDate.ToUniversalTime()).ToUnixTimeMilliseconds(); if(-not $p.CommandLine.Contains($env:LH_OWNED_ENTRY) -or -not $p.CommandLine.Contains('--port 3124') -or $p.ExecutablePath -ne $env:LH_OWNED_EXE -or [Math]::Abs($ms-[double]$env:LH_OWNED_START) -gt 5000){exit 8}; Stop-Process -Id $p.ProcessId -Force; $q=Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; if($q){$q.WaitForExit(20000) | Out-Null}; if(Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue){exit 9}}"
                result=subprocess.run(['powershell','-NoProfile','-NonInteractive','-Command',script],env={**env,'LH_OWNED_PID':str(child['pid']),'LH_OWNED_ENTRY':str(repo/'node_modules/next/dist/bin/next'),'LH_OWNED_EXE':child['executable'],'LH_OWNED_START':str(child['startedAt'])},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=25)
                child_stopped=child_stopped and result.returncode==0
        except Exception:child_stopped=False
    if started:
        try:
            assert (root/'OWNED_SYNTHETIC_TEST.txt').read_text(encoding='utf-8')=='readonly-pilot-8009095144'
            assert not bool(getattr(root.lstat(),'st_file_attributes',0) & 0x400) and not bool(getattr(data.lstat(),'st_file_attributes',0) & 0x400)
            pid_lines=(data/'postmaster.pid').read_text(encoding='utf-8').splitlines()
            assert pathlib.Path(pid_lines[1]).resolve()==data.resolve() and int(pid_lines[3])==port
            verify="$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$env:LH_PG_PID); if(-not $p -or $p.ExecutablePath -ne $env:LH_PG_EXE -or -not $p.CommandLine.Replace([char]92,[char]47).ToLowerInvariant().Contains($env:LH_PG_DATA.Replace([char]92,[char]47).ToLowerInvariant()) -or [Math]::Abs(([DateTimeOffset]$p.CreationDate.ToUniversalTime()).ToUnixTimeSeconds()-[double]$env:LH_PG_START) -gt 5){exit 8}"
            subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',verify],env={**env,'LH_PG_PID':pid_lines[0],'LH_PG_EXE':exe('postgres'),'LH_PG_DATA':str(data),'LH_PG_START':pid_lines[2]},check=True,timeout=10,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            run('pg-stop',[exe('pg_ctl'),'-D',str(data),'-m','fast','-w','-t','45','stop'],50,root,cleanup=True)
            stopped=not (data/'postmaster.pid').exists()
        except Exception:pass
    work_status=status
    status='PASS' if work_status=='PASS' and stopped and child_stopped and time.monotonic()-begin<1800 else 'REFUSED'
    result={'status':status,'workStatus':work_status,'phase':work_phase,'steps':steps,'freshSyntheticOnly':True,'expectedSchemaMigrationCount':55,'clusterStopped':stopped,'ownedNextStopped':child_stopped,'privateRoot':True,'externalCalls':0,'storageDeliveries':0,'runnerCalls':0,'productionAccess':False,'publicIngressTested':False,'localHttpsMode':a.https,'globalE1Tested':False,'elapsedSeconds':round(time.monotonic()-begin,3)}
    (root/'sanitized-result.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result),flush=True)
    sys.exit(0 if status=='PASS' and stopped and child_stopped and time.monotonic()-begin<1800 else 1)
