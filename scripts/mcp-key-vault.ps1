param([switch]$VerifyOnly)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'MCP_KEY_VAULT_WINDOWS_REQUIRED' }
# Operator preparation only. Never print/export private material or set cloud env.
$vaultDir = Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'
$vaultFile = Join-Path $vaultDir 'keys.dpapi'
$backupFile = Join-Path $vaultDir 'keys.backup.dpapi'
$entropy = [Text.Encoding]::UTF8.GetBytes('LegalHubMcp/keyvault/v1')
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$systemSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
function Set-PrivateAcl([string]$Path, [bool]$Directory) {
  $acl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() }
  $acl.SetAccessRuleProtection($true,$false)
  $acl.SetOwner($sid)
  foreach ($identity in @($sid,$systemSid)) {
    $rule = if ($Directory) {
      [Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
    } else { [Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','Allow') }
    $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $Path -AclObject $acl
}
function Assert-PrivateAcl([string]$Path) {
  $acl = Get-Acl -LiteralPath $Path
  if (-not $acl.AreAccessRulesProtected) { throw 'MCP_KEY_VAULT_INHERITED_ACL' }
  foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($sid.Value,$systemSid.Value)) { throw 'MCP_KEY_VAULT_EXCESS_ACL' }
  }
}
function To-Url64([byte[]]$Bytes) { [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+','-').Replace('/','_') }
function From-Url64([string]$Text) {
  $text64 = $Text.Replace('-','+').Replace('_','/')
  [Convert]::FromBase64String($text64.PadRight([int]([Math]::Ceiling($text64.Length/4.0)*4),'='))
}
if (-not (Test-Path -LiteralPath $vaultDir)) {
  if ($VerifyOnly) { throw 'MCP_KEY_VAULT_MISSING' }
  New-Item -ItemType Directory -Path $vaultDir | Out-Null
  Set-PrivateAcl $vaultDir $true
}
if ((Get-Item -LiteralPath $vaultDir).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'MCP_KEY_VAULT_REPARSE_POINT' }
Assert-PrivateAcl $vaultDir
if (-not (Test-Path -LiteralPath $vaultFile)) {
  if ($VerifyOnly) { throw 'MCP_KEY_VAULT_MISSING' }
  if (Test-Path -LiteralPath $backupFile) { throw 'MCP_KEY_VAULT_RECOVERY_REQUIRED_NO_REGENERATION' }
  $rsa = [Security.Cryptography.RSA]::Create(3072)
  try {
    $p = $rsa.ExportParameters($true)
    $jwk = [ordered]@{ kty='RSA'; alg='RS256'; use='sig'; kid=[guid]::NewGuid().ToString('N'); n=(To-Url64 $p.Modulus); e=(To-Url64 $p.Exponent); d=(To-Url64 $p.D); p=(To-Url64 $p.P); q=(To-Url64 $p.Q); dp=(To-Url64 $p.DP); dq=(To-Url64 $p.DQ); qi=(To-Url64 $p.InverseQ) }
    $keys = [ordered]@{ version=1; createdAt=[DateTime]::UtcNow.ToString('o'); deployed=$false; MCP_ENABLED='false'; MCP_JWKS=(@{keys=@($jwk)}|ConvertTo-Json -Depth 6 -Compress); MCP_COOKIE_KEYS=(@([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48)))|ConvertTo-Json -AsArray -Compress); MCP_PRIVATE_KEY=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) }
    $plain = [Text.Encoding]::UTF8.GetBytes(($keys|ConvertTo-Json -Depth 6 -Compress))
    try { $sealed = [Security.Cryptography.ProtectedData]::Protect($plain,$entropy,$scope) }
    finally { [Array]::Clear($plain,0,$plain.Length) }
    # CreateNew prevents overwriting active keys or accidentally rotating them.
    $stream = [IO.File]::Open($vaultFile,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { $stream.Write($sealed,0,$sealed.Length) } finally { $stream.Dispose() }
    Set-PrivateAcl $vaultFile $false
    [IO.File]::WriteAllBytes($backupFile,$sealed)
    Set-PrivateAcl $backupFile $false
  } finally { $rsa.Dispose() }
}
Assert-PrivateAcl $vaultFile
if (-not (Test-Path -LiteralPath $backupFile)) { throw 'MCP_KEY_VAULT_BACKUP_MISSING' }
Assert-PrivateAcl $backupFile
$primary = [IO.File]::ReadAllBytes($vaultFile)
$backup = [IO.File]::ReadAllBytes($backupFile)
if (-not [Security.Cryptography.CryptographicOperations]::FixedTimeEquals($primary,$backup)) { throw 'MCP_KEY_VAULT_BACKUP_MISMATCH' }
$recovered = [Security.Cryptography.ProtectedData]::Unprotect($backup,$entropy,$scope)
try { $keys = [Text.Encoding]::UTF8.GetString($recovered)|ConvertFrom-Json }
finally { [Array]::Clear($recovered,0,$recovered.Length) }
if ($keys.version -ne 1 -or $keys.deployed -or $keys.MCP_ENABLED -ne 'false' -or [Convert]::FromBase64String($keys.MCP_PRIVATE_KEY).Length -ne 32) { throw 'MCP_KEY_VAULT_CONTRACT' }
$cookieKeys = $keys.MCP_COOKIE_KEYS|ConvertFrom-Json -NoEnumerate
if ($cookieKeys.Count -ne 1 -or $cookieKeys[0].Length -lt 32) { throw 'MCP_KEY_VAULT_COOKIE_CONTRACT' }
$jwk = ($keys.MCP_JWKS|ConvertFrom-Json).keys[0]
$p = [Security.Cryptography.RSAParameters]::new()
$p.Modulus=From-Url64 $jwk.n; $p.Exponent=From-Url64 $jwk.e; $p.D=From-Url64 $jwk.d
$p.P=From-Url64 $jwk.p; $p.Q=From-Url64 $jwk.q; $p.DP=From-Url64 $jwk.dp; $p.DQ=From-Url64 $jwk.dq; $p.InverseQ=From-Url64 $jwk.qi
$rsa = [Security.Cryptography.RSA]::Create()
try {
  $rsa.ImportParameters($p)
  $probe = [Text.Encoding]::UTF8.GetBytes('LegalHub MCP local key recovery proof')
  $signature = $rsa.SignData($probe,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
  if (-not $rsa.VerifyData($probe,$signature,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)) { throw 'MCP_KEY_VAULT_RSA_RECOVERY' }
} finally { $rsa.Dispose() }
$refused=$false
try { $unexpected=[Security.Cryptography.ProtectedData]::Unprotect($backup,[Text.Encoding]::UTF8.GetBytes('wrong-purpose'),$scope); [Array]::Clear($unexpected,0,$unexpected.Length) }
catch { $refused=$true }
if (-not $refused) { throw 'MCP_KEY_VAULT_PURPOSE_CHECK' }
# The kid and location are nonsecret. DPAPI recovery requires this Windows profile.
[pscustomobject]@{status='MCP_KEY_VAULT_PASS';directory=$vaultDir;kid=$jwk.kid;encryptedBackup=$true;acl='current-user-and-SYSTEM';recovery='same-Windows-profile-only';deployed=$false;integrationEnabled=$false}|ConvertTo-Json -Compress
