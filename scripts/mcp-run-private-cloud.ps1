Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_CURRENT_USER_PROFILE_REQUIRED'}
$LASTEXITCODE=0
& (Join-Path $PSScriptRoot 'mcp-private-owner-profile.ps1')
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
$dir=Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'
$file=Join-Path $dir 'private-owner.dpapi'
$entropy=[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/private-owner/ubxqqhveaitnsdeicjva/v1')
$raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
try{$profile=[Text.Encoding]::UTF8.GetString($raw)|ConvertFrom-Json}finally{[Array]::Clear($raw,0,$raw.Length)}
$profile|Add-Member -NotePropertyName vaultDirectory -NotePropertyValue $dir
$start=[Diagnostics.ProcessStartInfo]::new('node');$start.ArgumentList.Add((Join-Path $PSScriptRoot 'mcp-private-cloud-readiness.mjs'))
$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$start.WorkingDirectory=Split-Path $PSScriptRoot -Parent
$start.Environment.Clear()
foreach($entry in [Environment]::GetEnvironmentVariables().GetEnumerator()){if($entry.Key -match '^(path|systemroot|windir|temp|tmp|localappdata|userprofile|home|PRIVATE_RESTORE_QA_URL)$'){$start.Environment[$entry.Key]=[string]$entry.Value}}
$process=[Diagnostics.Process]::Start($start)
try{
  $process.StandardInput.Write(($profile|ConvertTo-Json -Compress));$process.StandardInput.Close();$profile=$null
  $output=$process.StandardOutput.ReadToEndAsync();$errors=$process.StandardError.ReadToEndAsync();$process.WaitForExit()
  Write-Output $output.GetAwaiter().GetResult();Write-Output $errors.GetAwaiter().GetResult();$result=$process.ExitCode
}finally{$process.Dispose()}
# Only protected dumps created by this exact tool. Never export credentials/keys.
foreach($dump in Get-ChildItem -LiteralPath $dir -Filter 'private-cloud-*.dump' -File){
  if($dump.Name -notmatch '^private-cloud-[a-f0-9]{32}\.dump$' -or ($dump.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'PRIVATE_BACKUP_PATH_REFUSED'}
  $bytes=[IO.File]::ReadAllBytes($dump.FullName);$backupEntropy=[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/private-backup/ubxqqhveaitnsdeicjva/v1')
  try{
    $sealed=[Security.Cryptography.ProtectedData]::Protect($bytes,$backupEntropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $target=$dump.FullName+'.dpapi';$stream=[IO.File]::Open($target,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$stream.Write($sealed,0,$sealed.Length)}finally{$stream.Dispose()}
    $check=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($target),$backupEntropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    try{if(-not [Security.Cryptography.CryptographicOperations]::FixedTimeEquals($bytes,$check)){throw 'PRIVATE_BACKUP_RECOVERY_MISMATCH'}}finally{[Array]::Clear($check,0,$check.Length)}
    Remove-Item -LiteralPath $dump.FullName
    Write-Output 'PRIVATE_LOGICAL_BACKUP_DPAPI_RECOVERY_PASS current-Windows-profile only; no off-machine claim'
  }finally{[Array]::Clear($bytes,0,$bytes.Length)}
}
exit $result
