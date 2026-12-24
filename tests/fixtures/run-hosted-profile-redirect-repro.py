"""Fresh private zero-DB TLS redirect diagnostic; no application or provider."""
import argparse,json,os,pathlib,subprocess,sys,time
sys.dont_write_bytecode=True
repo=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(repo/'scripts'))
from readonly_pilot_job import OwnedWindowsJob
p=argparse.ArgumentParser();p.add_argument('--root',required=True);a=p.parse_args()
root=pathlib.Path(a.root)
assert os.name=='nt' and root.is_absolute() and not root.exists() and root.parent.is_dir()
assert root.parent.resolve()==root.parent
assert not any(x.is_symlink() or bool(getattr(x.lstat(),'st_file_attributes',0)&0x400) for x in [root.parent,*root.parent.parents])
base={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','USERPROFILE','APPDATA','COMSPEC','HOME'}}
root.mkdir()
acl_script="$ErrorActionPreference='Stop'; $r=$env:LH_FIXTURE_ROOT; $u=[Security.Principal.WindowsIdentity]::GetCurrent().User; $d=[IO.DirectoryInfo]::new($r); $o=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Owner); if($o.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $u.Value){exit 8}; $a=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Access); $a.SetAccessRuleProtection($true,$false); foreach($x in @($a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))){$a.RemoveAccessRuleSpecific($x)}; $a.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($u,'FullControl','ContainerInherit,ObjectInherit','None','Allow')); [IO.FileSystemAclExtensions]::SetAccessControl($d,$a); $b=[IO.FileSystemAclExtensions]::GetAccessControl($d,[Security.AccessControl.AccessControlSections]::Access); $q=@($b.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])); if(-not $b.AreAccessRulesProtected -or $q.Count -ne 1 -or $q[0].IdentityReference.Value -ne $u.Value -or $q[0].FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $q[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow){exit 9}"
subprocess.run(['pwsh','-NoProfile','-NonInteractive','-Command',acl_script],env={**base,'LH_FIXTURE_ROOT':str(root)},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=20,check=True)
marker=root/'HOSTED_PROFILE_SYNTHETIC_8027132641';marker.write_text('hosted-profile-synthetic-only-v1',encoding='utf-8')
openssl='C:/Program Files/Git/usr/bin/openssl.exe'
steps=[['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=LegalHubSyntheticRedirectCA','-keyout',str(root/'ca.key'),'-out',str(root/'ca.crt')],['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=127.0.0.1','-keyout',str(root/'server.key'),'-out',str(root/'server.csr')],['x509','-req','-in',str(root/'server.csr'),'-CA',str(root/'ca.crt'),'-CAkey',str(root/'ca.key'),'-CAcreateserial','-days','1','-extfile',str(root/'server.ext'),'-out',str(root/'server.crt')]]
(root/'server.ext').write_text('subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature,keyEncipherment\n',encoding='utf-8')
started=time.monotonic();job=None;child=None;stopped=False;result={'status':'REFUSED','scope':'static303/zeroDB/privatefreshCA'}
try:
 for command in steps:subprocess.run([openssl,*command],cwd=repo,env=base,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=20,check=True)
 job=OwnedWindowsJob()
 env={**base,'LH_REDIRECT_REPRO_ROOT':str(root),'NODE_EXTRA_CA_CERTS':str(root/'ca.crt'),'NEXT_TELEMETRY_DISABLED':'1','DATABASE_URL':'postgresql://synthetic@127.0.0.1:1/never_connect'}
 with (root/'node.log').open('wb') as log:
  child=subprocess.Popen(['node',str(repo/'tests/fixtures/hosted-profile-redirect-repro.mjs')],cwd=repo,env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,close_fds=True)
  job.assign(child)
  with (root/'owned-job-ready').open('x',encoding='utf-8') as ready:ready.write('assigned');ready.flush();os.fsync(ready.fileno())
  child.wait(timeout=90)
 result=json.loads((root/'redirect-result.json').read_text(encoding='utf-8'))
 result['nodeExit']=child.returncode
except Exception as error:result['driverErrorClass']=type(error).__name__
finally:
 if job:
  stopped=job.stop()
  if child:
   try:child.wait(timeout=5)
   except Exception:pass
 result['ownedProcessJobStopped']=stopped
 result['elapsedSeconds']=round(time.monotonic()-started,3)
 result['zeroDb']=True;result['appSourceChanges']=False;result['nativeTlsWaiver']=False;result['osTrustChanged']=False
 if stopped:
  assert marker.read_text(encoding='utf-8')=='hosted-profile-synthetic-only-v1'
  for name in ['ca.key','ca.crt','ca.srl','server.key','server.csr','server.crt','server.ext','owned-job-ready']:
   file=root/name
   if file.exists():
    assert file.resolve().parent==root and not file.is_symlink() and not bool(getattr(file.lstat(),'st_file_attributes',0)&0x400)
    file.unlink()
  result['knownCryptoFilesRemoved']=True
 if not stopped or result.get('nodeExit')!=0:result['status']='REFUSED'
 (root/'sanitized-result.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
 print(json.dumps(result))
