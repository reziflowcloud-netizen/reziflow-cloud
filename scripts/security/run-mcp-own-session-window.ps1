# One already-approved metadata window. Never imports/creates credentials or retries.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_CURRENT_USER_REQUIRED'}
$vault=Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'
$intentFile=Join-Path $vault 'read-only-route-topology-budget-8027322151.intent.json'
$resultFile=Join-Path $vault 'read-only-route-topology-budget-8027322151.receipt.json'
$repo=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$script:SafeWindowBlockers=@(
  'PRIVATE_PATH_REFUSED','PRIVATE_OWNER_REFUSED','PRIVATE_ACL_REFUSED','PROTECTED_VAULT_REQUIRED',
  'APPROVED_SOURCE_SHAPE_REFUSED','EXISTING_IDENTITY_SCOPE_REFUSED','EXISTING_RUNTIME_IDENTITY_MISSING',
  'EXISTING_PHYSICAL_PIN_MISSING','EXISTING_CA_REFUSED','APPROVED_CA_CERTIFICATE_SET_MALFORMED',
  'APPROVED_CA_CERTIFICATE_SET_MISMATCH','EXISTING_ROUTE_APPROVAL_REFUSED','CRM_LOCAL_STATE_REQUIRES_RECONCILIATION',
  'APPROVED_LOCAL_DRIVER_MISSING','WINDOW_BUDGET_EXHAUSTED_NO_RETRY','OWN_PROBE_START_REFUSED',
  'OWN_PROBE_TIMEOUT_NO_RETRY','OWN_PROBE_OUTPUT_UNCERTAIN_NO_RETRY','OWN_PROBE_EXIT_REFUSED',
  'OWN_PROBE_PROJECTION_REFUSED','OWN_PROBE_STATUS_REFUSED'
)
function Stop-Window([string]$Code) {
  $failure=[InvalidOperationException]::new('LOCAL_WINDOW_REFUSED')
  if($Code -cin $script:SafeWindowBlockers){$failure.Data['LegalHubWindowBlocker']=$Code}
  throw $failure
}
function Read-CaSet([string]$Path) {
  $item=Get-Item -LiteralPath $Path
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint -or $item.Length -lt 1 -or $item.Length -gt 262144){Stop-Window 'EXISTING_CA_REFUSED'}
  $bytes=[IO.File]::ReadAllBytes($Path)
  try{$text=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)}catch{Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
  if($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF){$text=$text.Substring(1)}
  $pattern='-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----'
  $blocks=[regex]::Matches($text,$pattern)
  if($blocks.Count -lt 1 -or $blocks.Count -gt 32 -or ([regex]::Replace($text,$pattern,'') -replace '[ \t\r\n]','') -cne ''){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
  $hashes=[Collections.Generic.List[string]]::new()
  foreach($block in $blocks){
    $base64=$block.Groups[1].Value -replace '[ \t\r\n]',''
    if(-not $base64 -or $base64 -cnotmatch '^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$'){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
    $der=[Convert]::FromBase64String($base64)
    if([Convert]::ToBase64String($der) -cne $base64){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
    $cert=$null
    try{
      $cert=[Security.Cryptography.X509Certificates.X509Certificate2]::new([byte[]]$der)
      if([Convert]::ToBase64String($cert.RawData) -cne $base64){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
      $hash=[BitConverter]::ToString([Security.Cryptography.SHA256]::HashData($der)).Replace('-','').ToLowerInvariant()
      if($hashes.Contains($hash)){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'}
      $hashes.Add($hash)
    }catch{
      Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'
    }finally{if($cert){$cert.Dispose()}}
  }
  return [pscustomobject]@{count=$hashes.Count;hashes=@($hashes|Sort-Object);fileSha256=[BitConverter]::ToString([Security.Cryptography.SHA256]::HashData($bytes)).Replace('-','').ToLowerInvariant()}
}
function Assert-Private([string]$Path) {
  $item=Get-Item -LiteralPath $Path
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){Stop-Window 'PRIVATE_PATH_REFUSED'}
  $acl=Get-Acl -LiteralPath $Path
  if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){Stop-Window 'PRIVATE_OWNER_REFUSED'}
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($sid.Value,'S-1-5-18')){Stop-Window 'PRIVATE_ACL_REFUSED'}
  }
}
function Save-New([string]$Path,$Value) {
  $bytes=[Text.Encoding]::UTF8.GetBytes(($Value|ConvertTo-Json -Depth 12 -Compress))
  $stream=[IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try {$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)} finally {$stream.Dispose()}
  Assert-Private $Path
}
function Literal-From([string]$Text,[string]$Pattern) {
  $matches=[regex]::Matches($Text,$Pattern)
  if($matches.Count -ne 1){Stop-Window 'APPROVED_SOURCE_SHAPE_REFUSED'}
  return $matches[0].Groups[1].Value
}
function Read-Sealed([string]$Name,[string]$Entropy) {
  $path=Join-Path $vault $Name;Assert-Private $path
  $bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),[Text.Encoding]::UTF8.GetBytes($Entropy),[Security.Cryptography.DataProtectionScope]::CurrentUser)
  try{return [Text.Encoding]::UTF8.GetString($bytes)|ConvertFrom-Json}finally{[Array]::Clear($bytes,0,$bytes.Length)}
}
Assert-Private $vault
if(-not (Get-Acl -LiteralPath $vault).AreAccessRulesProtected){Stop-Window 'PROTECTED_VAULT_REQUIRED'}
if((Test-Path -LiteralPath $intentFile) -or (Test-Path -LiteralPath $resultFile)) {
  Write-Output 'EXISTING_WINDOW_DO_NOT_REPLAY'
  exit 3
}
# CreateNew+Flush(true) records the sole attempt before profile access or network.
$start=[DateTimeOffset]::UtcNow
$intent=[ordered]@{scope='8010981047-readonly-topology-v1';approval='8027322151';coordinator='8030395713';attempt=[Guid]::NewGuid().ToString('N');startUtc=$start.ToString('o');deadlineUtc=$start.AddMinutes(30).ToString('o');noRestart=$true}
Save-New $intentFile $intent
$watch=[Diagnostics.Stopwatch]::StartNew()
$result=[ordered]@{version=1;approval='8027322151';coordinator='8030395713';scope=$intent.scope;startUtc=$intent.startUtc;status='UNKNOWN';firstBlocker=$null;privateRuntime='UNKNOWN';crmReader='UNKNOWN';webAuth='UNKNOWN';fleetCapacity='UNKNOWN';publisherSessionState='UNKNOWN';databaseProbeInvocations=0;businessQueries=0;otherSessionQueries=0;credentialChanges=0;productionChanges=0;integrationEnabled=$false;replayAllowed=$false}
$child=$null;$childStarted=$false;$pending=$null;$pre=$null;$payload=$null
try {
  $oldScript=Get-Content -LiteralPath (Join-Path $vault 'Verify-Private-Prisma-Logins.ps1') -Raw
  $oldProbe=Get-Content -LiteralPath (Join-Path $vault 'Verify-Private-Prisma-Logins.mjs') -Raw
  $oldPrepare=Get-Content -LiteralPath (Join-Path $vault 'Prepare-Narrow-Mcp-Identities.ps1') -Raw
  $entropy=Literal-From $oldScript "UTF8.GetBytes\('([^']+)'\)"
  $preEntropy=Literal-From $oldPrepare "Read-Sealed 'identity-prerequisites\.dpapi' '([^']+)'"
  $pending=Read-Sealed 'service-identities.pending.dpapi' $entropy
  $pre=Read-Sealed 'identity-prerequisites.dpapi' $preEntropy
  $purpose=Literal-From $oldProbe "assert.equal\(input.pending.purpose,'([^']+)'\)"
  if($pending.version -ne 1 -or $pending.purpose -ne $purpose){Stop-Window 'EXISTING_IDENTITY_SCOPE_REFUSED'}
  $runtimeRole=Literal-From $oldProbe "kind:name==='([^']+)'"
  $roles=@($pending.roles|Where-Object role -eq $runtimeRole)
  if($roles.Count -ne 1 -or $roles[0].password.Length -lt 64){Stop-Window 'EXISTING_RUNTIME_IDENTITY_MISSING'}
  $hostPin=Literal-From $oldProbe "url.hostname='([^']+)'"
  $suffix=Literal-From $oldProbe "url.username=name\+'([^']+)'"
  $template=Literal-From $oldProbe "new URL\('([^']+)'\)"
  $binding=$pre.private.identity.binding
  if($binding -notmatch '^[a-f0-9]{64}$'){Stop-Window 'EXISTING_PHYSICAL_PIN_MISSING'}
  $cfgPath=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenance/config.json'
  $cfg=Get-Content -LiteralPath $cfgPath -Raw|ConvertFrom-Json
  $ca=$cfg.tlsRootCertFile
  if(-not $ca -or ((Get-Item -LiteralPath $ca).Attributes -band [IO.FileAttributes]::ReparsePoint)){Stop-Window 'EXISTING_CA_REFUSED'}
  # Certificate trust is an exact DER set; PEM formatting is not its identity.
  # Retain the ACTUAL existing bytes as the subsequent driver's immutable pin.
  $approvedCaFile=Join-Path $repo 'certs/supabase-prod-ca-2021.pem'
  $actualCaSet=Read-CaSet $ca;$approvedCaSet=Read-CaSet $approvedCaFile
  if($actualCaSet.count -ne $approvedCaSet.count -or @(Compare-Object -ReferenceObject $actualCaSet.hashes -DifferenceObject $approvedCaSet.hashes -CaseSensitive).Count){Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MISMATCH'}
  $caHash=$actualCaSet.fileSha256;$approvedCaHash=$approvedCaSet.fileSha256
  $prior=Get-Content -LiteralPath (Join-Path $vault 'private-prisma-logins.json') -Raw|ConvertFrom-Json
  $priorRoute=@($prior.evidence|Where-Object { $_.kind -eq 'runtime' -and [string]$_.port -eq '5432' -and $_.actualLogin -and $_.strictClientTls -and $_.backendTls })
  if($priorRoute.Count -ne 1){Stop-Window 'EXISTING_ROUTE_APPROVAL_REFUSED'}
  $crmPrior=Get-Content -LiteralPath (Join-Path $vault 'crm-inert-reader-result.json') -Raw|ConvertFrom-Json
  if($crmPrior.readerCanLogin -ne $false -or $crmPrior.actualReaderLoginVerified -ne $false){Stop-Window 'CRM_LOCAL_STATE_REQUIRES_RECONCILIATION'}
  # This is local custody evidence, not an assertion about unqueried live roles.
  $result.crmReader='UNKNOWN_LOCAL_NOLOGIN_RECORD';$result.webAuth='UNKNOWN_NO_APPROVED_LOCAL_PROFILE'
  $prismaPackage='D:\LegalHub Hosted Build Frozen5 8027132641\package.json'
  if(-not (Test-Path -LiteralPath $prismaPackage)){Stop-Window 'APPROVED_LOCAL_DRIVER_MISSING'}
  $uri=[UriBuilder]::new($template);$uri.Host=$hostPin;$uri.Port=5432;$uri.UserName=$runtimeRole+$suffix;$uri.Password=$roles[0].password
  $uri.Query='sslmode=require&sslaccept=strict&sslcert='+[Uri]::EscapeDataString($ca)+'&connection_limit=1&connect_timeout=3&pool_timeout=1&socket_timeout=5'
  $payload=@{approval='8027322151';window=$intent.scope;deadline=$start.AddMinutes(30).ToUnixTimeMilliseconds();url=$uri.Uri.AbsoluteUri;role=$runtimeRole;poolerUser=$runtimeRole+$suffix;host=$hostPin;port='5432';binding=$binding;caFile=$ca;caSha256=$caHash;approvedCaFile=$approvedCaFile;approvedCaSha256=$approvedCaHash;prismaPackage=$prismaPackage}
  $info=[Diagnostics.ProcessStartInfo]::new();$info.FileName=(Get-Command node.exe).Source
  $info.WorkingDirectory=$repo;$info.UseShellExecute=$false;$info.CreateNoWindow=$true
  $info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
  $info.ArgumentList.Add((Join-Path $PSScriptRoot 'mcp-own-session-probe.mjs'))
  $saved=@{};foreach($name in @('PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOME')){if($info.Environment.ContainsKey($name)){$saved[$name]=$info.Environment[$name]}}
  $info.Environment.Clear();foreach($name in $saved.Keys){$info.Environment[$name]=$saved[$name]}
  $info.Environment['DATABASE_URL']='postgresql://synthetic@127.0.0.1:1/never_connect';$info.Environment['MCP_ENABLED']='false';$info.Environment['NEXT_TELEMETRY_DISABLED']='1'
  $child=[Diagnostics.Process]::new();$child.StartInfo=$info
  if([DateTimeOffset]::UtcNow -ge $start.AddMinutes(30).AddSeconds(-40)){Stop-Window 'WINDOW_BUDGET_EXHAUSTED_NO_RETRY'}
  if(-not $child.Start()){Stop-Window 'OWN_PROBE_START_REFUSED'}
  $childStarted=$true;$result.databaseProbeInvocations=1
  $outTask=$child.StandardOutput.ReadToEndAsync();$errTask=$child.StandardError.ReadToEndAsync()
  $child.StandardInput.Write(($payload|ConvertTo-Json -Depth 6 -Compress));$child.StandardInput.Close()
  $payload=$null;$pending=$null;$pre=$null;$uri=$null;$roles=$null
  if(-not $child.WaitForExit(30000)){$child.Kill();$child.WaitForExit(5000)|Out-Null;Stop-Window 'OWN_PROBE_TIMEOUT_NO_RETRY'}
  if(-not $outTask.Wait(2000) -or -not $errTask.Wait(2000)){Stop-Window 'OWN_PROBE_OUTPUT_UNCERTAIN_NO_RETRY'}
  $text=$outTask.Result
  if($child.ExitCode -ne 0 -or $text.Length -gt 8192){Stop-Window 'OWN_PROBE_EXIT_REFUSED'}
  $own=$text|ConvertFrom-Json;$text=$null
  $allowed=@('kind','status','blocker','identityMatches','readOnly','backendTls','narrowRole','ownRoleLimitKnown','serverConfigurationObserved','fleetCapacity','otherSessionsRead','physicalBinding','driverCode','connectionRequested')
  if(@($own.PSObject.Properties.Name|Where-Object {$_ -notin $allowed}).Count){Stop-Window 'OWN_PROBE_PROJECTION_REFUSED'}
  if($own.status -notin @('PASS','STOP','UNKNOWN')){Stop-Window 'OWN_PROBE_STATUS_REFUSED'}
  $result.privateRuntime=$own
  if($own.status -eq 'STOP'){$result.status='STOP';$result.firstBlocker=$own.blocker}
  elseif($own.status -ne 'PASS'){$result.firstBlocker=$own.blocker}
  else{$result.firstBlocker='NO_APPROVED_CRM_WEB_AUTH_PROFILE';$result.status='PARTIAL_VERIFIED_UNKNOWN_GATES'}
} catch {
  # Fixed identifiers only: never emit exception messages, streams or profile values.
  $result.status='UNKNOWN';$result.firstBlocker='APPROVED_LOCAL_PREREQUISITE_OR_PROBE_REFUSED'
  $safeCode=$_.Exception.Data['LegalHubWindowBlocker']
  if($safeCode -is [string] -and $safeCode -cin $script:SafeWindowBlockers){$result.firstBlocker=$script:SafeWindowBlockers|Where-Object {$_ -ceq $safeCode}|Select-Object -First 1}
} finally {
  if($childStarted -and -not $child.HasExited){try{$child.Kill();$child.WaitForExit(5000)|Out-Null}catch{}}
  $result.ownedProbeExited=(-not $childStarted -or $child.HasExited)
  if(-not $result.ownedProbeExited){$result.status='STOP';$result.firstBlocker='OWN_PROBE_EXIT_UNVERIFIED_NO_RETRY'}
  $result.elapsedSeconds=[Math]::Round($watch.Elapsed.TotalSeconds,3)
  $result.endUtc=[DateTimeOffset]::UtcNow.ToString('o')
  $result.underThirtyMinutes=($watch.Elapsed.TotalMinutes -lt 30)
  Save-New $resultFile $result
  $pending=$null;$pre=$null;$payload=$null
}
$result|ConvertTo-Json -Depth 8 -Compress
