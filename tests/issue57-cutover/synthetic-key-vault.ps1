# Test-only CurrentUser DPAPI custody of a newly generated artificial cleanup key.
param([ValidateSet('Save','Read')][string]$Mode,[string]$Root,[string]$Nonce,[string]$Path)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '../../scripts/local-maintenance/core.ps1')
Assert-PrivateAcl $Root;Assert-NotReparsePoint $Root
$marker=Join-Path $Root 'CUTOVER_OWNED.txt'
Assert-NotReparsePoint $marker
if([IO.File]::ReadAllText($marker) -cne $Nonce -or $Nonce -cnotmatch '^[a-f0-9]{32}$'){throw 'SYNTHETIC_CUSTODY_OWNERSHIP_REFUSED'}
$target=Assert-ChildPath $Root $Path
Assert-NotReparsePoint ([IO.Path]::GetDirectoryName($target))
$entropy=[Text.Encoding]::UTF8.GetBytes('LegalHub/Synthetic-Cutover/'+$Nonce)
if($Mode -ceq 'Save'){
 if(Test-Path -LiteralPath $target){throw 'SYNTHETIC_CUSTODY_ALREADY_EXISTS'}
 $raw=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
 try{
  if($raw.Length -ne 32){throw 'SYNTHETIC_KEY_INVALID'}
  $protected=[Security.Cryptography.ProtectedData]::Protect($raw,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  $stream=[IO.File]::Open($target,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$stream.Write($protected,0,$protected.Length)}finally{$stream.Dispose()};Set-PrivateAcl $target
  Write-Output 'SYNTHETIC_KEY_SAVED'
 }finally{[Array]::Clear($raw,0,$raw.Length)}
}else{
 Assert-PrivateAcl $target;Assert-NotReparsePoint $target
 $raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($target),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 try{if($raw.Length -ne 32){throw 'SYNTHETIC_KEY_INVALID'};[Console]::Out.Write([Convert]::ToBase64String($raw))}finally{[Array]::Clear($raw,0,$raw.Length)}
}
