# NEW authorization8034198789. STDIN preparation never consumes a window.
param([Parameter(Mandatory=$true)][string]$ControlRoot,[switch]$ValidateOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'VERIFIED_WINDOWS_REQUIRED'}
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false,$true)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$script:WindowStarted=$false;$script:StartUtc=$null;$script:PrivateDigest=$null
$script:Intent=$null;$script:Extensions=[Collections.Generic.List[object]]::new()
$script:Sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$nodeScript=Join-Path $PSScriptRoot 'mcp-qualified-probe.mjs'
function Refuse([string]$Code){$e=[InvalidOperationException]::new('VERIFIED_LOCAL_REFUSED');$e.Data['VerifiedCode']=$Code;throw $e}
function Read-Input {
 $builder=[Text.StringBuilder]::new();$buffer=[char[]]::new(4096);$watch=[Diagnostics.Stopwatch]::StartNew()
 while($true){$remaining=5000-[int]$watch.ElapsedMilliseconds;if($remaining -le 0){Refuse 'STDIN_TIMEOUT'};$task=[Console]::In.ReadAsync($buffer,0,$buffer.Length);if(-not $task.Wait($remaining)){Refuse 'STDIN_TIMEOUT'};if($task.Result -eq 0){break};[void]$builder.Append($buffer,0,$task.Result);if($builder.Length -gt 131072){Refuse 'STDIN_SIZE_REFUSED'}}
 if(-not $builder.Length){Refuse 'STDIN_EMPTY'};return $builder.ToString()|ConvertFrom-Json -Depth 30
}
function Check-Root([string]$Path,[bool]$Protected) {
 $directory=Get-Item -LiteralPath $Path
 if(-not $directory.PSIsContainer -or [IO.Path]::GetFullPath($Path) -cne $directory.FullName){Refuse 'CONTROL_ROOT_REFUSED'}
 for($p=$directory;$null -ne $p;$p=$p.Parent){if($p.Attributes -band [IO.FileAttributes]::ReparsePoint){Refuse 'CONTROL_ROOT_REFUSED'}}
 $acl=Get-Acl -LiteralPath $directory.FullName
 if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $script:Sid.Value -or ($Protected -and -not $acl.AreAccessRulesProtected)){Refuse 'CONTROL_OWNER_REFUSED'}
 foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($script:Sid.Value,'S-1-5-18')){Refuse 'CONTROL_ACL_REFUSED'}}
 return $directory.FullName
}
function Check-Pins($Envelope) {
 foreach($pin in @($Envelope.sourcePins)+@($Envelope.provenancePins)){$item=Get-Item -LiteralPath $pin.path;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-FileHash -LiteralPath $pin.path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $pin.sha256){Refuse 'DISPATCH_FILE_PIN_REFUSED'}}
 foreach($profile in @($Envelope.profiles|Where-Object status -eq 'ready')){foreach($pair in @(@{p=$profile.caFile;h=$profile.caSha256},@{p=$profile.approvedCaFile;h=$profile.approvedCaSha256})){$item=Get-Item -LiteralPath $pair.p;if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-FileHash -LiteralPath $pair.p -Algorithm SHA256).Hash.ToLowerInvariant() -cne $pair.h){Refuse 'DISPATCH_CA_PIN_REFUSED'}}}
}
function Save-New([string]$Path,$Value) {$bytes=[Text.Encoding]::UTF8.GetBytes(($Value|ConvertTo-Json -Depth 20 -Compress));$file=[IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);try{$file.Write($bytes,0,$bytes.Length);$file.Flush($true)}finally{$file.Dispose()}}
# Node waits for input until assignment to this owned job succeeds.
Add-Type -TypeDefinition @"
using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Threading;
public sealed class LegalHubVerifiedChildJob803419 : IDisposable {
 [StructLayout(LayoutKind.Sequential)] struct Basic { public long a,b; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
 [StructLayout(LayoutKind.Sequential)] struct Io { public ulong a,b,c,d,e,f; }
 [StructLayout(LayoutKind.Sequential)] struct Limits { public Basic basic; public Io io; public UIntPtr p,j,pp,pj; }
 [StructLayout(LayoutKind.Sequential)] struct Accounting { public long a,b,c,d; public uint faults,total,active,terminated; }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObjectW(IntPtr a,string b);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr h,int cls,ref Limits info,uint len);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr h,IntPtr p);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr h,uint c);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr h,int cls,out Accounting info,uint len,IntPtr needed);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 IntPtr handle;
 public LegalHubVerifiedChildJob803419(){handle=CreateJobObjectW(IntPtr.Zero,null);if(handle==IntPtr.Zero)throw new Exception("JOB_CREATE_REFUSED");var v=new Limits();v.basic.flags=0x2000;if(!SetInformationJobObject(handle,9,ref v,(uint)Marshal.SizeOf<Limits>())){Dispose();throw new Exception("JOB_LIMIT_REFUSED");}}
 public void Assign(Process p){if(!AssignProcessToJobObject(handle,p.Handle))throw new Exception("JOB_ASSIGN_REFUSED");}
 public bool Stop(){if(handle==IntPtr.Zero)return true;Accounting a;if(QueryInformationJobObject(handle,1,out a,(uint)Marshal.SizeOf<Accounting>(),IntPtr.Zero)&&a.active==0)return true;if(!TerminateJobObject(handle,1))return false;var s=Stopwatch.StartNew();while(s.ElapsedMilliseconds<5000){if(!QueryInformationJobObject(handle,1,out a,(uint)Marshal.SizeOf<Accounting>(),IntPtr.Zero))return false;if(a.active==0)return true;Thread.Sleep(20);}return false;}
 public void Dispose(){if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;}}
}
"@
function Invoke-Node($Request,[bool]$Dispatch) {
 Check-Pins $Request.envelope
 $info=[Diagnostics.ProcessStartInfo]::new();$info.FileName=(Get-Command node.exe).Source
 $info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.WorkingDirectory=(Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
 $info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
 $info.StandardInputEncoding=[Text.UTF8Encoding]::new($false);$info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
 $info.ArgumentList.Add($nodeScript)
 $system=@{};foreach($name in @('PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME')){if($info.Environment.ContainsKey($name)){$system[$name]=$info.Environment[$name]}}
 $info.Environment.Clear();foreach($name in $system.Keys){$info.Environment[$name]=$system[$name]}
 $info.Environment['DATABASE_URL']='postgresql://synthetic@127.0.0.1:1/never_connect';$info.Environment['MCP_ENABLED']='false';$info.Environment['NEXT_TELEMETRY_DISABLED']='1'
 $child=[Diagnostics.Process]::new();$child.StartInfo=$info;$started=$false;$job=$null;$stopped=$false;$timedOut=$false;$text='';$code=$null;$outTask=$null;$errTask=$null
 try {
  $job=[LegalHubVerifiedChildJob803419]::new();if(-not $child.Start()){Refuse 'NODE_START_REFUSED'};$started=$true;$job.Assign($child)
  $outTask=$child.StandardOutput.ReadToEndAsync();$errTask=$child.StandardError.ReadToEndAsync();Check-Pins $Request.envelope
  if($Dispatch) {
   if(-not $script:WindowStarted){$script:StartUtc=[DateTimeOffset]::UtcNow;$script:Intent=[ordered]@{version=1;authorization='8034198789';mode=$Request.envelope.mode;firstDispatchUtc=$script:StartUtc.ToString('o');inputDigest=$script:PrivateDigest;scope='own-metadata-three-profiles';noReplay=$true};Save-New $script:IntentPath $script:Intent;$script:WindowStarted=$true}
   elseif(([DateTimeOffset]::UtcNow-$script:StartUtc).TotalMinutes -gt 30){$script:Extensions.Add(@{utc=[DateTimeOffset]::UtcNow.ToString('o');reason='finish remaining original defined profile; individual timeout remains bounded'})}
   $Request.dispatchUtc=[DateTimeOffset]::UtcNow.ToString('o')
  }
  # First execute input delivery is the external dispatch boundary.
  $child.StandardInput.Write(($Request|ConvertTo-Json -Depth 30 -Compress));$child.StandardInput.Close()
  $limit=if($Dispatch){20000}else{15000};if(-not $child.WaitForExit($limit)){$timedOut=$true}else{$code=$child.ExitCode}
 } finally {
  if($job){$stopped=$job.Stop();$job.Dispose()};if($started -and -not $child.HasExited){try{$child.Kill();$child.WaitForExit(3000)|Out-Null}catch{}}
  if($started -and $outTask -and $errTask){if($outTask.Wait(2000) -and $errTask.Wait(2000)){$text=$outTask.Result}else{Refuse 'NODE_OUTPUT_UNCERTAIN'}}
 }
 if(-not $stopped -or ($started -and -not $child.HasExited)){Refuse 'OWN_NODE_JOB_NOT_STOPPED'}
 if($text.Length -gt 32768){Refuse 'NODE_OUTPUT_SIZE_REFUSED'}
 $records=@();foreach($line in $text.Split([char]10)){if($line.Trim()){$records+=($line|ConvertFrom-Json -Depth 20)}}
 if($records.Count -gt 2){Refuse 'NODE_OUTPUT_SHAPE_REFUSED'}
 return @{exit=$code;timedOut=$timedOut;records=$records;ownedJobStopped=$stopped}
}
$public=[ordered]@{authorization='8034198789';scope='own-technical-metadata';status='UNKNOWN';phase='local-preflight';externalWindowStarted=$false;actualConnectionRequests=0;profiles=@();businessQueries=0;otherSessionQueries=0;productionChanges=0;integrationEnabled=$false;replayAllowed=$false;ownedNodeJobsStopped=$true;extensions=@()}
try {
 $envelope=Read-Input;$approved=$envelope.mode -eq 'approved';$ControlRoot=Check-Root $ControlRoot $approved
 if($approved){$expected=(Get-Item -LiteralPath (Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221')).FullName;if($ControlRoot -cne $expected){Refuse 'APPROVED_CONTROL_ROOT_REFUSED'}}
 elseif($envelope.mode -eq 'synthetic'){$synthetic=(Get-Item -LiteralPath $envelope.syntheticRoot).FullName;if(-not $ControlRoot.StartsWith($synthetic+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){Refuse 'SYNTHETIC_CONTROL_ROOT_REFUSED'}}else{Refuse 'MODE_REFUSED'}
 $script:IntentPath=Join-Path $ControlRoot 'metadata-8034198789.intent.json';$script:ResultPath=Join-Path $ControlRoot 'metadata-8034198789.result.json'
 if(-not $ValidateOnly -and ((Test-Path -LiteralPath $script:IntentPath) -or (Test-Path -LiteralPath $script:ResultPath))){Refuse 'EXISTING_NEW_WINDOW_DO_NOT_REPLAY'}
 $validation=Invoke-Node @{phase='validate';envelope=$envelope} $false
 if($validation.exit -ne 0 -or $validation.timedOut -or $validation.records.Count -ne 1){Refuse 'VALIDATION_CHILD_REFUSED'}
 $valid=$validation.records[0];if($valid.type -ne 'validation' -or $valid.status -ne 'PASS' -or $valid.networkCalls -ne 0 -or $valid.prismaLoaded -ne $false){if($valid.PSObject.Properties['blocker']){$public.validation=@{status='REFUSED';blocker=$valid.blocker;networkCalls=$valid.networkCalls;prismaLoaded=$valid.prismaLoaded}};Refuse 'VALIDATION_REFUSED'}
 $script:PrivateDigest=$valid.digest;$public.validation=@{status='PASS';networkCalls=0;prismaLoaded=$false;sourceFilesChecked=$valid.sourceFilesChecked;provenanceFilesChecked=$valid.provenanceFilesChecked}
 foreach($purpose in $valid.missing){$public.profiles+=@{purpose=$purpose;status='UNKNOWN';blocker='APPROVED_LOCAL_PROFILE_MISSING';connectionRequested=$false}}
 if($ValidateOnly){$public.status='LOCAL_PREFLIGHT_PASS';$public.phase='validated-zero-network'}
 elseif($valid.ready.Count -eq 0){$public.status='UNKNOWN';$public.blocker='NO_APPROVED_READY_PROFILE'}
 else {
  $stop=$false
  foreach($purpose in $valid.ready){
   if($stop){$public.profiles+=@{purpose=$purpose;status='UNKNOWN';blocker='NOT_ATTEMPTED_AFTER_SAFE_STOP';connectionRequested=$false};continue}
   $call=Invoke-Node @{phase='execute';envelope=$envelope;validatedDigest=$script:PrivateDigest;purpose=$purpose;dispatchUtc='pending'} $true
   $dispatch=@($call.records|Where-Object type -eq 'dispatch');$outputs=@($call.records|Where-Object type -eq 'result')
   if($dispatch.Count -gt 1 -or $outputs.Count -gt 1){Refuse 'EXECUTE_RECEIPT_SHAPE_REFUSED'}
   $requested=$dispatch.Count -eq 1 -and $dispatch[0].purpose -eq $purpose -and $dispatch[0].connectionRequested -eq $true;if($requested){$public.actualConnectionRequests++}
   if($call.exit -ne 0 -or $call.timedOut -or $outputs.Count -ne 1){$row=@{purpose=$purpose;status='UNKNOWN';blocker='OWN_CHILD_TIMEOUT_OR_CRASH';connectionRequested=$requested};$stop=$true}
   else {
    $row=$outputs[0];$allowed=@('type','purpose','status','blocker','connectionRequested','identityMatches','readOnly','backendTls','narrowRole','ownRoleLimitKnown','serverConfigurationObserved','fleetCapacity','otherSessionsRead','physicalBinding','driverCode','sqlstate','driverCategory','acquisition','acquisitionStage','technicalRights','networkCalls','prismaLoaded')
    if(@($row.PSObject.Properties.Name|Where-Object {$_ -notin $allowed}).Count -or $row.purpose -ne $purpose -or $row.status -notin @('PASS','STOP','UNKNOWN')){Refuse 'EXECUTE_RECEIPT_SHAPE_REFUSED'}
    if($row.status -ne 'PASS'){$stop=$true}
   }
   $public.profiles+=$row
  }
  $public.phase='external-window-closed';$public.status=if(@($public.profiles|Where-Object status -ne 'PASS').Count){'PARTIAL_OR_UNKNOWN'}else{'PASS_OWN_METADATA_ONLY'}
 }
} catch {
 $public.status='REFUSED';$public.blocker='LOCAL_OR_CHILD_REFUSED';$code=$_.Exception.Data['VerifiedCode']
 $allow=@('STDIN_TIMEOUT','STDIN_SIZE_REFUSED','STDIN_EMPTY','CONTROL_ROOT_REFUSED','CONTROL_OWNER_REFUSED','CONTROL_ACL_REFUSED','DISPATCH_FILE_PIN_REFUSED','DISPATCH_CA_PIN_REFUSED','NODE_START_REFUSED','NODE_OUTPUT_UNCERTAIN','OWN_NODE_JOB_NOT_STOPPED','NODE_OUTPUT_SIZE_REFUSED','NODE_OUTPUT_SHAPE_REFUSED','APPROVED_CONTROL_ROOT_REFUSED','SYNTHETIC_CONTROL_ROOT_REFUSED','MODE_REFUSED','EXISTING_NEW_WINDOW_DO_NOT_REPLAY','VALIDATION_CHILD_REFUSED','VALIDATION_REFUSED','NO_APPROVED_READY_PROFILE','EXECUTE_RECEIPT_SHAPE_REFUSED')
 if($code -is [string] -and $code -cin $allow){$public.blocker=$allow|Where-Object {$_ -ceq $code}|Select-Object -First 1};if($code -in @('OWN_NODE_JOB_NOT_STOPPED','NODE_OUTPUT_UNCERTAIN')){$public.ownedNodeJobsStopped=$false}
} finally {
 if($script:WindowStarted){$end=[DateTimeOffset]::UtcNow;$public.externalWindowStarted=$true;$public.firstDispatchUtc=$script:StartUtc.ToString('o');$public.endUtc=$end.ToString('o');$public.elapsedSeconds=[Math]::Round(($end-$script:StartUtc).TotalSeconds,3);$public.extensions=@($script:Extensions);Save-New $script:ResultPath $public}
}
$public|ConvertTo-Json -Depth 20 -Compress
