# Selected existing private-runtime profile only; no owner/app credential fallback.
# Default is a zero-network preflight. -Execute uses NEW authorization8034198789.
param([switch]$Execute)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_CURRENT_USER_REQUIRED'}
$repo=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$vault=Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$phase='local-custody';$externalWrapperInvoked=$false
$pending=$null;$pre=$null;$payload=$null;$rows=$null;$envelope=$null
function Stop-Preparation([string]$Code){$e=[InvalidOperationException]::new('LOCAL_PREPARATION_REFUSED');$e.Data['PreparationCode']=$Code;throw $e}
function Private-File([string]$Path) {
 $item=Get-Item -LiteralPath $Path
 if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){Stop-Preparation 'PRIVATE_PATH_REFUSED'}
 $acl=Get-Acl -LiteralPath $Path
 if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){Stop-Preparation 'PRIVATE_OWNER_REFUSED'}
 foreach($r in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($r.AccessControlType -ne 'Allow' -or $r.IdentityReference.Value -notin @($sid.Value,'S-1-5-18')){Stop-Preparation 'PRIVATE_ACL_REFUSED'}}
 return $item.FullName
}
function One-Literal([string]$Text,[string]$Pattern) {
 $found=[regex]::Matches($Text,$Pattern)
 if($found.Count -ne 1){Stop-Preparation 'APPROVED_SOURCE_SHAPE_REFUSED'}
 return $found[0].Groups[1].Value
}
function Open-Existing([string]$Name,[string]$Entropy) {
 $file=Private-File (Join-Path $vault $Name)
 $bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),[Text.Encoding]::UTF8.GetBytes($Entropy),[Security.Cryptography.DataProtectionScope]::CurrentUser)
 try{return [Text.Encoding]::UTF8.GetString($bytes)|ConvertFrom-Json}finally{[Array]::Clear($bytes,0,$bytes.Length)}
}
function Invoke-PrivateJson([string]$Program,[string[]]$Arguments,[string]$InputJson,[int]$TimeoutMs) {
 $info=[Diagnostics.ProcessStartInfo]::new();$info.FileName=$Program;$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.WorkingDirectory=$repo
 $info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
 $info.StandardInputEncoding=[Text.UTF8Encoding]::new($false);$info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
 foreach($arg in $Arguments){$info.ArgumentList.Add($arg)}
 $allowed=@{};foreach($n in @('PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME')){if($info.Environment.ContainsKey($n)){$allowed[$n]=$info.Environment[$n]}}
 $info.Environment.Clear();foreach($n in $allowed.Keys){$info.Environment[$n]=$allowed[$n]}
 $info.Environment['DATABASE_URL']='postgresql://synthetic@127.0.0.1:1/never_connect';$info.Environment['MCP_ENABLED']='false';$info.Environment['NEXT_TELEMETRY_DISABLED']='1'
 $child=[Diagnostics.Process]::new();$child.StartInfo=$info;$started=$false
 try{
  if(-not $child.Start()){Stop-Preparation 'LOCAL_CHILD_START_REFUSED'};$started=$true
  $outTask=$child.StandardOutput.ReadToEndAsync();$errTask=$child.StandardError.ReadToEndAsync()
  $child.StandardInput.Write($InputJson);$child.StandardInput.Close()
  if(-not $child.WaitForExit($TimeoutMs)){Stop-Preparation 'LOCAL_CHILD_TIMEOUT'}
  if(-not $outTask.Wait(2000) -or -not $errTask.Wait(2000)){Stop-Preparation 'LOCAL_CHILD_OUTPUT_UNCERTAIN'}
  $text=$outTask.Result
  if($child.ExitCode -ne 0 -or $text.Length -gt 131072){Stop-Preparation 'LOCAL_CHILD_EXIT_REFUSED'}
  return ($text|ConvertFrom-Json -Depth 30)
 }finally{if($started -and -not $child.HasExited){try{$child.Kill();$child.WaitForExit(5000)|Out-Null}catch{}};$child.Dispose()}
}
try {
 $null=Private-File $vault
 if(-not (Get-Acl -LiteralPath $vault).AreAccessRulesProtected){Stop-Preparation 'PROTECTED_VAULT_REQUIRED'}
 $files=@('Verify-Private-Prisma-Logins.ps1','Verify-Private-Prisma-Logins.mjs','Prepare-Narrow-Mcp-Identities.ps1','service-identities.pending.dpapi','identity-prerequisites.dpapi','private-prisma-logins.json','crm-inert-reader-result.json')|ForEach-Object {Private-File (Join-Path $vault $_)}
 # Capture provenance BEFORE any content read or credential projection, then
 # require the same bytes after projection and again at the actual dispatch.
 $cfgItem=Get-Item -LiteralPath (Join-Path $env:LOCALAPPDATA 'LegalHubMaintenance/config.json')
 if($cfgItem.PSIsContainer -or ($cfgItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-Acl -LiteralPath $cfgItem.FullName).GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){Stop-Preparation 'APPROVED_METADATA_CONFIGURATION_REFUSED'}
 $cfgPath=$cfgItem.FullName
 $initialHashes=@{}
 foreach($path in @($files)+@($cfgPath,$PSCommandPath)){$initialHashes[$path]=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()}
 $oldScript=Get-Content -LiteralPath (Join-Path $vault 'Verify-Private-Prisma-Logins.ps1') -Raw
 $oldProbe=Get-Content -LiteralPath (Join-Path $vault 'Verify-Private-Prisma-Logins.mjs') -Raw
 $oldPrepare=Get-Content -LiteralPath (Join-Path $vault 'Prepare-Narrow-Mcp-Identities.ps1') -Raw
 $phase='existing-profile-projection'
 $entropy=One-Literal $oldScript "UTF8.GetBytes\('([^']+)'\)"
 $preEntropy=One-Literal $oldPrepare "Read-Sealed 'identity-prerequisites\.dpapi' '([^']+)'"
 $pending=Open-Existing 'service-identities.pending.dpapi' $entropy
 $pre=Open-Existing 'identity-prerequisites.dpapi' $preEntropy
 $purpose=One-Literal $oldProbe "assert.equal\(input.pending.purpose,'([^']+)'\)"
 if($pending.version -ne 1 -or $pending.purpose -ne $purpose){Stop-Preparation 'EXISTING_IDENTITY_SCOPE_REFUSED'}
 $role=One-Literal $oldProbe "kind:name==='([^']+)'"
 $rows=@($pending.roles|Where-Object role -eq $role)
 if($rows.Count -ne 1 -or $rows[0].password.Length -lt 64){Stop-Preparation 'EXISTING_RUNTIME_PROFILE_MISSING'}
 $hostPin=One-Literal $oldProbe "url.hostname='([^']+)'"
 $suffix=One-Literal $oldProbe "url.username=name\+'([^']+)'"
 $template=One-Literal $oldProbe "new URL\('([^']+)'\)"
 if($suffix -cnotmatch '^\.[a-z0-9]{20}$' -or ([Uri]$template).AbsolutePath -cne '/postgres'){Stop-Preparation 'EXISTING_ROUTE_SHAPE_REFUSED'}
 $prior=Get-Content -LiteralPath (Join-Path $vault 'private-prisma-logins.json') -Raw|ConvertFrom-Json
 if(@($prior.evidence|Where-Object {$_.kind -eq 'runtime' -and [string]$_.port -eq '5432' -and $_.actualLogin -and $_.strictClientTls -and $_.backendTls}).Count -ne 1){Stop-Preparation 'EXISTING_ROUTE_APPROVAL_REFUSED'}
 $binding=$pre.private.identity.binding
 if($binding -cnotmatch '^[a-f0-9]{64}$'){Stop-Preparation 'EXISTING_TARGET_PIN_REFUSED'}
 # Pending CRM credentials/historical NOLOGIN are not runtime-profile approval.
 # Only the existing public CA-file setting is projected from this owner-held
 # nonsecret configuration; sealed credentials retain the exclusive ACL guard.
 $cfg=Get-Content -LiteralPath $cfgPath -Raw|ConvertFrom-Json
 $ca=(Get-Item -LiteralPath $cfg.tlsRootCertFile).FullName
 $approvedCa=(Get-Item -LiteralPath (Join-Path $repo 'certs/supabase-prod-ca-2021.pem')).FullName
 $profile=[ordered]@{purpose='private-runtime';status='ready';role=$role;username=$role+$suffix;password=$rows[0].password;host=$hostPin;port=5432;database='postgres';binding=$binding;routingNamespace=$suffix.Substring(1);routeSha256='pending';caFile=$ca;approvedCaFile=$approvedCa;caSha256='pending';approvedCaSha256='pending'}
 $phase='driver-source-and-provenance-pins'
 $prismaPackage=(Get-Item -LiteralPath (Join-Path $repo 'package.json')).FullName
 $probe=(Get-Item -LiteralPath (Join-Path $PSScriptRoot 'mcp-qualified-probe.mjs')).FullName
 $node=(Get-Command node.exe).Source
 $pinPaths=@($files)+@($cfgPath,$ca,$approvedCa,$PSCommandPath)
 # This helper reads files only; dummy argv1 avoids the imported CLI entry guard.
 $helper=@'
import {pathToFileURL} from 'node:url';
import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire,syncBuiltinESMExports} from 'node:module';
const require=createRequire(import.meta.url);let calls=0;
const deny=()=>{calls++;throw Error('PIN_HELPER_NETWORK_REFUSED')};
require('node:net').Socket.prototype.connect=deny;require('node:tls').connect=deny;require('node:dns').lookup=deny;globalThis.fetch=deny;syncBuiltinESMExports();
const {pinRequiredFiles,routeDigest}=await import(pathToFileURL(process.argv[2]));
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const request=JSON.parse(raw);raw='';
const files=request.paths.map(inputPath=>{const path=realpathSync.native(inputPath);if(!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink())throw Error('PIN_PATH_REFUSED');return{inputPath,path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')}});
process.stdout.write(JSON.stringify({pins:pinRequiredFiles(process.argv[3]),files,routeSha256:routeDigest(request.route),networkCalls:calls,prismaLoaded:false}));
'@
 $route=@{host=$hostPin;port=5432;database='postgres';role=$role;username=$role+$suffix;routingNamespace=$suffix.Substring(1)}
 $pins=Invoke-PrivateJson $node @('--input-type=module','-e',$helper,'pin-read-only',$probe,$prismaPackage) (@{paths=$pinPaths;route=$route}|ConvertTo-Json -Depth 8 -Compress) 15000
 if($pins.networkCalls -ne 0 -or $pins.prismaLoaded -ne $false){Stop-Preparation 'PIN_HELPER_BOUNDARY_REFUSED'}
 foreach($path in $initialHashes.Keys){
  $current=@($pins.files|Where-Object inputPath -ceq $path)
  if($current.Count -ne 1 -or $current[0].sha256 -cne $initialHashes[$path]){Stop-Preparation 'PROVENANCE_CHANGED_DURING_PREPARATION'}
 }

 $caPin=@($pins.files|Where-Object inputPath -eq $ca);$approvedPin=@($pins.files|Where-Object inputPath -eq $approvedCa);$selfPin=@($pins.files|Where-Object inputPath -eq $PSCommandPath)
 if($caPin.Count -ne 1 -or $approvedPin.Count -ne 1 -or $selfPin.Count -ne 1){Stop-Preparation 'SELECTED_PIN_SHAPE_REFUSED'}
 $profile.caFile=$caPin[0].path;$profile.caSha256=$caPin[0].sha256;$profile.approvedCaFile=$approvedPin[0].path;$profile.approvedCaSha256=$approvedPin[0].sha256;$profile.routeSha256=$pins.routeSha256
 $sourcePins=@($pins.pins)+@(@{path=$selfPin[0].path;sha256=$selfPin[0].sha256})
 $provenance=@($pins.files|Where-Object {$_.inputPath -notin @($PSCommandPath,$ca,$approvedCa)}|ForEach-Object {@{path=$_.path;sha256=$_.sha256}})
 $envelope=@{version=1;authorization='8034198789';mode='approved';prismaPackage=$prismaPackage;sourcePins=$sourcePins;provenancePins=$provenance;profiles=@(@{purpose='web-auth';status='missing'},@{purpose='analytics-reader';status='missing'},$profile)}
 $payload=$envelope|ConvertTo-Json -Depth 20 -Compress
 $phase=if($Execute){'new-approved-window'}else{'validated-zero-network-preflight'}
 $arguments=@('-NoProfile','-NonInteractive','-File',(Join-Path $PSScriptRoot 'mcp-qualified-window.ps1'),'-ControlRoot',$vault)
 if(-not $Execute){$arguments+='-ValidateOnly'}
 $externalWrapperInvoked=[bool]$Execute
 $result=Invoke-PrivateJson (Get-Command pwsh.exe).Source $arguments $payload 180000
 $serialized=$result|ConvertTo-Json -Depth 20 -Compress
 foreach($hidden in @($rows[0].password,$role,$hostPin,$role+$suffix,$binding)){if($hidden -and $serialized.Contains($hidden)){Stop-Preparation 'PUBLIC_RESULT_PROJECTION_REFUSED'}}
 if($result.authorization -ne '8034198789' -or $result.businessQueries -ne 0 -or $result.otherSessionQueries -ne 0 -or $result.productionChanges -ne 0 -or $result.integrationEnabled -ne $false){Stop-Preparation 'PUBLIC_RESULT_PROJECTION_REFUSED'}
 $serialized
}catch{
 $allow=@('PRIVATE_PATH_REFUSED','PRIVATE_OWNER_REFUSED','PRIVATE_ACL_REFUSED','PROTECTED_VAULT_REQUIRED','APPROVED_SOURCE_SHAPE_REFUSED','EXISTING_IDENTITY_SCOPE_REFUSED','EXISTING_RUNTIME_PROFILE_MISSING','EXISTING_ROUTE_SHAPE_REFUSED','EXISTING_ROUTE_APPROVAL_REFUSED','EXISTING_TARGET_PIN_REFUSED','APPROVED_METADATA_CONFIGURATION_REFUSED','LOCAL_CHILD_START_REFUSED','LOCAL_CHILD_TIMEOUT','LOCAL_CHILD_OUTPUT_UNCERTAIN','LOCAL_CHILD_EXIT_REFUSED','PIN_HELPER_BOUNDARY_REFUSED','PROVENANCE_CHANGED_DURING_PREPARATION','SELECTED_PIN_SHAPE_REFUSED','PUBLIC_RESULT_PROJECTION_REFUSED')
 $code=$_.Exception.Data['PreparationCode'];$safe='LOCAL_PREPARATION_REFUSED';if($code -is [string] -and $code -cin $allow){$safe=$code}
 [ordered]@{authorization='8034198789';status='LOCAL_PREPARATION_REFUSED';phase=$phase;blocker=$safe;externalDispatchState=if($externalWrapperInvoked){'UNKNOWN_CHECK_NEW_DURABLE_RECEIPT'}else{'NOT_STARTED'};rawErrorOutput=$false}|ConvertTo-Json -Compress
}finally{$pending=$null;$pre=$null;$payload=$null;$rows=$null;$envelope=$null;$profile=$null;$pins=$null}
