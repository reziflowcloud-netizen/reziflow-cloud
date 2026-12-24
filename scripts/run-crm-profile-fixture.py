"""Fresh CRM profile setup/rollback and serving-client integration on synthetic schema55.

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

p.add_argument('--pilot-flow',action='store_true')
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
env.update({'NEXT_TELEMETRY_DISABLED':'1','DATABASE_URL':'postgresql://synthetic@127.0.0.1:1/never_connect','MCP_CRM_PROFILE_TEST_ROOT':str(root)})
# Atomically create the absent leaf with its owner and protected DACL. Do not
# take ownership of an inherited Administrators-owned root on a hosted runner.
# Native exclusive creation refuses an existing/racing leaf without mutation.
acl_script=r"""
$ErrorActionPreference='Stop'
$r=$env:LH_FIXTURE_ROOT
$u=[Security.Principal.WindowsIdentity]::GetCurrent().User
$d=[IO.DirectoryInfo]::new($r)
if($d.Exists -or [IO.File]::Exists($r)){exit 8}
for($p=$d.Parent;$null -ne $p;$p=$p.Parent){
  if(-not $p.Exists -or ($p.Attributes -band [IO.FileAttributes]::ReparsePoint)){exit 8}
}
$a=[Security.AccessControl.DirectorySecurity]::new()
$a.SetOwner($u)
$a.SetAccessRuleProtection($true,$false)
$a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($u,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LegalHubCrmFixtureDirectory8031920168 {
  [StructLayout(LayoutKind.Sequential)]
  public struct SecurityAttributes {
    public int nLength;
    public IntPtr lpSecurityDescriptor;
    [MarshalAs(UnmanagedType.Bool)] public bool bInheritHandle;
  }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool CreateDirectoryW(string path, ref SecurityAttributes attributes);
}
'@
$bytes=$a.GetSecurityDescriptorBinaryForm()
$memory=[Runtime.InteropServices.Marshal]::AllocHGlobal($bytes.Length)
try {
  [Runtime.InteropServices.Marshal]::Copy($bytes,0,$memory,$bytes.Length)
  $sa=[LegalHubCrmFixtureDirectory8031920168+SecurityAttributes]::new()
  $sa.nLength=[Runtime.InteropServices.Marshal]::SizeOf($sa)
  $sa.lpSecurityDescriptor=$memory
  $sa.bInheritHandle=$false
  if(-not [LegalHubCrmFixtureDirectory8031920168]::CreateDirectoryW($r,[ref]$sa)){exit 8}
} finally {[Runtime.InteropServices.Marshal]::FreeHGlobal($memory)}
$d.Refresh()
if(-not $d.Exists -or ($d.Attributes -band [IO.FileAttributes]::ReparsePoint)){exit 9}
$b=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Owner -bor [Security.AccessControl.AccessControlSections]::Access)
$q=@($b.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
$expectedInheritance=[Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
if($b.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $u.Value -or -not $b.AreAccessRulesProtected -or $q.Count -ne 1 -or $q[0].IdentityReference.Value -ne $u.Value -or $q[0].FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $q[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow -or $q[0].IsInherited -or $q[0].InheritanceFlags -ne $expectedInheritance -or $q[0].PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None){exit 9}
"""
try:
    subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',acl_script],env={**env,'LH_FIXTURE_ROOT':str(root)},check=True,timeout=20,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
except (subprocess.SubprocessError,OSError):
    print(json.dumps({'status':'REFUSED','phase':'private-root-create','rawOutput':False}),flush=True)
    sys.exit(1)
assert root.is_dir() and not root.is_symlink() and not bool(getattr(root.lstat(),'st_file_attributes',0) & 0x400),'PRIVATE_ROOT_IDENTITY_REFUSED'
assert root.resolve(strict=True)==root and root.parent.resolve(strict=True)==root.parent,'PRIVATE_ROOT_PARENT_CHANGED_REFUSED'
assert all(x.is_dir() and not x.is_symlink() and not bool(getattr(x.lstat(),'st_file_attributes',0) & 0x400) for x in [root.parent,*root.parent.parents]),'PRIVATE_ROOT_ANCESTOR_CHANGED_REFUSED'
(root/'CRM_PROFILES_SYNTHETIC_8031920168').write_text('crm-profiles-synthetic-only-v1',encoding='utf-8')
data=root/'data'
with socket.socket() as s:
    s.bind(('127.0.0.1',0));port=s.getsockname()[1]
assert port>1024 and port!=5432
password=secrets.token_urlsafe(48)
pw=root/'init-password';pw.write_text(password,encoding='utf-8')
steps=[];started=False;phase='initial';status='REFUSED';begin=time.monotonic();job_stopped=True;profile_summary=None

def run(label,args,timeout=90,cwd=repo,extra=None,input=None,cleanup=False):
    global phase,job_stopped,profile_summary
    phase=label
    assert cleanup or time.monotonic()-begin<1650,'FIXTURE_WINDOW_EXPIRED'
    limit=timeout if cleanup else min(timeout,max(1,1650-(time.monotonic()-begin)))
    # pg_ctl gets no pipe at all. The server has its own statement-free log.
    # Other tools have bounded in-memory readers; daemon pipe EOF is never awaited.
    daemon_control=label in {'pg-start','pg-stop','pg-stop-signal'}
    job=OwnedWindowsJob() if label=='actual-crm-profiles' else None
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
    if ok and label=='actual-crm-profiles':
        records=[]
        pilot_checks=set()
        for line in captured.splitlines():
            try:
                value=json.loads(line)
                if value.get('event')=='CRM_PROFILE_INTEGRATION_PASS':records.append(value)
                if value.get('event')=='CRM_PROFILE_CHECK' and value.get('status')=='PASS' and value.get('name','').startswith('pilot-'):
                    pilot_checks.add(value['name'])
            except (ValueError,AttributeError):pass
        assert len(records)==1,'CRM_PROFILE_SUMMARY_REQUIRED'
        if a.pilot_flow:
            assert len(pilot_checks)==16 and 'pilot-journal-no-release-on-revocation' in pilot_checks,'PILOT_FLOW_INCOMPLETE'
            print('PILOT_AUTHORITY_SYNTHETIC_PASS checks=16 vendorCalls=0',flush=True)
        value=records[0]
        assert type(value.get('checks')) is int and 1<=value['checks']<=128 and value.get('schemaMigrations')==55 and value.get('authColumns')==16 and value.get('readerColumns')==31 and value.get('authReaderSamePhysicalCrm') is True and value.get('privateDistinct') is True and value.get('actualVendorCalls')==0 and value.get('liveTargets')==0,'CRM_PROFILE_SUMMARY_REFUSED'
        profile_summary={'event':'CRM_PROFILE_SCOPE_PROOF_PASS','checks':value['checks'],'schemaMigrations':55,'authColumns':16,'readerColumns':31,'authReaderSamePhysicalCrm':True,'privateDistinct':True,'actualVendorCalls':0,'liveTargets':0}
        print(json.dumps(profile_summary),flush=True)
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
    if a.pilot_flow:env['MCP_PILOT_FLOW_TEST']='1'
    env['ANALYTICS_QA_URL']=url
    env['MCP_HOSTED_PSQL']=exe('psql')
    env['NODE_EXTRA_CA_CERTS']=str(root/'ca.crt')

    run('schema55-migrate',['node','node_modules/prisma/build/index.js','migrate','deploy'],240,repo,{'DATABASE_URL':url})
    run('actual-crm-profiles',['node','tests/run-crm-profile-integration.mjs'],600)
    status='PASS'
except Exception as error:
    print(json.dumps({'status':'REFUSED','phase':phase,'errorClass':type(error).__name__,'rawOutput':False}),flush=True)
finally:
    work_phase=phase
    stopped=False
    if pw.exists():pw.unlink()
    child_stopped=job_stopped
    child_record=root/'owned-crm-profile-processes.json'
    if child_record.exists():
        try:
            records=json.loads(child_record.read_text(encoding='utf-8'))
            assert all(x['repo']==str(repo) and isinstance(x['pid'],int) and x['pid']>0 and x['port'] in [3224,3225] for x in records)
            # The private Job must already have been drained to zero. A receipt
            # claiming a still-active child after successful Job drain is invalid.
            if any(x.get('active') for x in records) and not job_stopped:child_stopped=False
        except Exception:child_stopped=False
    if started:
        try:
            assert (root/'CRM_PROFILES_SYNTHETIC_8031920168').read_text(encoding='utf-8')=='crm-profiles-synthetic-only-v1'
            assert not bool(getattr(root.lstat(),'st_file_attributes',0) & 0x400) and not bool(getattr(data.lstat(),'st_file_attributes',0) & 0x400)
            pid_lines=(data/'postmaster.pid').read_text(encoding='utf-8').splitlines()
            assert pathlib.Path(pid_lines[1]).resolve()==data.resolve() and int(pid_lines[3])==port
            verify="$p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$env:LH_PG_PID); if(-not $p -or $p.ExecutablePath -ne $env:LH_PG_EXE -or -not $p.CommandLine.Replace([char]92,[char]47).ToLowerInvariant().Contains($env:LH_PG_DATA.Replace([char]92,[char]47).ToLowerInvariant()) -or [Math]::Abs(([DateTimeOffset]$p.CreationDate.ToUniversalTime()).ToUnixTimeSeconds()-[double]$env:LH_PG_START) -gt 5){exit 8}"
            subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',verify],env={**env,'LH_PG_PID':pid_lines[0],'LH_PG_EXE':exe('postgres'),'LH_PG_DATA':str(data),'LH_PG_START':pid_lines[2]},check=True,timeout=10,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            run('pg-stop-signal',[exe('pg_ctl'),'-D',str(data),'-m','fast','-W','stop'],10,root,cleanup=True)
            # Never wait on pg_ctl's server-process handle. Independently prove
            # the terminal state of the exact owned cluster under one deadline.
            end_stop=time.monotonic()+90
            while time.monotonic()<end_stop:
                if not (data/'postmaster.pid').exists():
                    status_probe=subprocess.run([exe('pg_ctl'),'-D',str(data),'status'],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=3)
                    own_log=(root/'server.log').read_text(encoding='utf-8',errors='replace')
                    if status_probe.returncode==3 and 'database system is shut down' in own_log:
                        stopped=True
                        steps.append({'name':'pg-terminal-stop','exit':status_probe.returncode,'expectedStatusNoServer':True,'pidAbsent':True,'cleanShutdownLogged':True})
                        print(json.dumps({'step':'pg-terminal-stop','status':'PASS'}),flush=True)
                        break
                time.sleep(.1)
        except Exception:pass
    work_status=status
    status='PASS' if work_status=='PASS' and stopped and child_stopped and time.monotonic()-begin<1800 else 'REFUSED'
    result={'status':status,'workStatus':work_status,'phase':work_phase,'steps':steps,'freshSyntheticOnly':True,'expectedSchemaMigrationCount':55,'clusterStopped':stopped,'ownedPrismaProcessStopped':child_stopped,'privateRoot':True,'externalCalls':0,'storageDeliveries':0,'runnerCalls':0,'productionAccess':False,'publicIngressTested':False,'localStrictTlsPostgres':True,'crmProfileSetupRollback':True,'globalE1Tested':False,'profileProof':profile_summary,'elapsedSeconds':round(time.monotonic()-begin,3)}
    (root/'sanitized-result.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result),flush=True)
    sys.exit(0 if status=='PASS' and stopped and child_stopped and time.monotonic()-begin<1800 else 1)
