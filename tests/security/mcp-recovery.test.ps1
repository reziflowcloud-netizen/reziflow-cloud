Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_FIXTURE_REQUIRED'}
$root=Join-Path $env:LOCALAPPDATA ('LegalHubMcp/recovery-test-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $root
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=[Security.AccessControl.DirectorySecurity]::new();$acl.SetAccessRuleProtection($true,$false);$acl.SetOwner($sid)
foreach($identity in @($sid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))){$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))}
Set-Acl -LiteralPath $root -AclObject $acl
$script=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../scripts/security/mcp-portable-recovery.ps1'))
$archive=Join-Path $root 'synthetic.age'
$record=[ordered]@{version=1;MCP_PRIVATE_KEY=[Convert]::ToBase64String([byte[]]::new(32));MCP_JWKS='synthetic-only';MCP_COOKIE_KEYS='synthetic-only'}
$raw=[Text.Encoding]::UTF8.GetBytes(($record|ConvertTo-Json -Compress))
try{$sealed=[Security.Cryptography.ProtectedData]::Protect($raw,[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/keyvault/v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)}finally{[Array]::Clear($raw,0,$raw.Length)}
[IO.File]::WriteAllBytes((Join-Path $root 'keys.dpapi'),$sealed)
$raw=[Text.Encoding]::UTF8.GetBytes('{"version":1,"purpose":"synthetic-only","roles":[{"role":"test_reader","password":"artificial fixture only"}]}')
try{$sealed=[Security.Cryptography.ProtectedData]::Protect($raw,[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/service-identities/v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)}finally{[Array]::Clear($raw,0,$raw.Length)}
[IO.File]::WriteAllBytes((Join-Path $root 'service-identities.pending.dpapi'),$sealed)
$wrapper=Join-Path $root 'child.ps1'
[IO.File]::WriteAllText($wrapper,@'
param([string]$Operation,[string]$Source,[string]$Vault,[string]$Archive)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$global:RecoveryTestInputCount=0
function global:Read-Host {
  param([string]$Prompt,[switch]$AsSecureString)
  $global:RecoveryTestInputCount++
  $text=$env:RECOVERY_TEST_PASSPHRASE
  if($env:RECOVERY_TEST_INPUT_MODE -eq 'short' -or ($env:RECOVERY_TEST_INPUT_MODE -eq 'retry' -and $global:RecoveryTestInputCount -eq 1)){$text='short artificial fixture'}
  if(($env:RECOVERY_TEST_INPUT_MODE -eq 'mismatch' -and $global:RecoveryTestInputCount % 2 -eq 0) -or ($env:RECOVERY_TEST_INPUT_MODE -eq 'retry' -and $global:RecoveryTestInputCount -eq 3)){$text+='different'}
  ConvertTo-SecureString $text -AsPlainText -Force
}
& $Source -Mode $Operation -VaultDirectory $Vault -ArchivePath $Archive
'@)
function Run([string]$Mode,[bool]$Wrong=$false,[string]$Vault=$root,[string]$InputMode='valid'){
  $start=[Diagnostics.ProcessStartInfo]::new((Get-Process -Id $PID).Path)
  $start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
  $start.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
  $start.Environment['RECOVERY_TEST_PASSPHRASE']=$(if($Wrong){'different artificial password used only for a negative test'}else{'artificial recovery password for isolated fixtures only'})
  $start.Environment['RECOVERY_TEST_INPUT_MODE']=$InputMode
  foreach($arg in @('-NoProfile','-File',$wrapper,$Mode,$script,$Vault,$archive)){$start.ArgumentList.Add($arg)}
  $child=[Diagnostics.Process]::Start($start)
  try{
    $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
    if(-not $child.WaitForExit(60000)){$child.Kill($true);throw 'RECOVERY_TEST_TIMEOUT'}
    $text=$stdout.GetAwaiter().GetResult();$null=$stderr.GetAwaiter().GetResult()
    return @{code=$child.ExitCode;text=$text}
  }finally{$start.Environment.Remove('RECOVERY_TEST_PASSPHRASE')|Out-Null;$start.Environment.Remove('RECOVERY_TEST_INPUT_MODE')|Out-Null;$child.Dispose()}
}
$short=Run 'Export' $false $root 'short'
if($short.code -eq 0 -or $short.text -notmatch 'минимум 32' -or (Test-Path -LiteralPath $archive)){throw 'SHORT_PASSWORD_GUIDANCE_FAILED'}
$mismatchInput=Run 'Export' $false $root 'mismatch'
if($mismatchInput.code -eq 0 -or $mismatchInput.text -notmatch 'не совпадают' -or (Test-Path -LiteralPath $archive)){throw 'MISMATCH_GUIDANCE_FAILED'}
$export=Run 'Export' $false $root 'retry'
if($export.code -ne 0 -or $export.text -notmatch 'MCP_PORTABLE_EXPORT_PASS' -or $export.text -notmatch 'слишком короткий' -or $export.text -notmatch 'не совпадают'){throw 'EXPORT_WITH_INPUT_RETRY_FAILED'}
$initial=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
$verify=Run 'Verify';if($verify.code -ne 0 -or $verify.text -notmatch 'MCP_PORTABLE_SOURCE_MATCH_PASS'){throw 'INDEPENDENT_PROCESS_READBACK_FAILED'}
$bad=Run 'Verify' $true;if($bad.code -eq 0){throw 'WRONG_PASSWORD_ACCEPTED'}
$repeat=Run 'Export';if($repeat.code -eq 0 -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $initial){throw 'EXISTING_ARCHIVE_OVERWRITTEN'}
$restoreRoot=Join-Path $env:LOCALAPPDATA ('LegalHubMcp/restore-'+[guid]::NewGuid().ToString('N'))
$restore=Run 'Restore' $false $restoreRoot
if($restore.code -ne 0 -or $restore.text -notmatch 'MCP_PORTABLE_RESTORE_PASS' -or -not(Test-Path -LiteralPath (Join-Path $restoreRoot 'service-identities.pending.dpapi'))){throw 'SOURCE_FREE_FRESH_RESTORE_FAILED'}
$restoreRepeat=Run 'Restore' $false $restoreRoot
if($restoreRepeat.code -eq 0){throw 'EXISTING_RESTORE_VAULT_OVERWRITTEN'}
# Swap only the synthetic protected source: the old archive must no longer match.
$record.MCP_PRIVATE_KEY=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$raw=[Text.Encoding]::UTF8.GetBytes(($record|ConvertTo-Json -Compress))
try{$sealed=[Security.Cryptography.ProtectedData]::Protect($raw,[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/keyvault/v1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)}finally{[Array]::Clear($raw,0,$raw.Length)}
[IO.File]::WriteAllBytes((Join-Path $root 'keys.dpapi'),$sealed)
$mismatch=Run 'Verify';if($mismatch.code -eq 0){throw 'STALE_BACKUP_ACCEPTED'}
# Only fixed fixture files; no recursive delete or externally computed deletion.
foreach($fixture in @($root,$restoreRoot)){
  foreach($item in Get-ChildItem -LiteralPath $fixture -File){
    if($item.Name -notin @('keys.dpapi','keys.backup.dpapi','service-identities.pending.dpapi','child.ps1','synthetic.age') -and $item.Name -notmatch '^recovery-receipt-[a-f0-9]{32}\.json$'){throw 'UNEXPECTED_FIXTURE_FILE'}
    Remove-Item -LiteralPath $item.FullName
  }
  Remove-Item -LiteralPath $fixture
}
Write-Output 'MCP_PORTABLE_RECOVERY_INTEGRATION_PASS 10/10: short-password guidance/refusal, mismatch guidance/refusal, successful input retry, export, separate-process readback, wrong-password refusal, archive overwrite refusal, source-free fresh restore, restore overwrite refusal, stale-source refusal; synthetic only'
