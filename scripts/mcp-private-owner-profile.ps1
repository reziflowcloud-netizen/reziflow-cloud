param([switch]$Import)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_CURRENT_USER_PROFILE_REQUIRED'}
try{[Console]::Title='LegalHub MCP private password - local only'}catch{}
$dir=Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'
$file=Join-Path $dir 'private-owner.dpapi'
$entropy=[Text.Encoding]::UTF8.GetBytes('LegalHubMcp/private-owner/ubxqqhveaitnsdeicjva/v1')
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
if(-not (Test-Path -LiteralPath $dir)){throw 'PREPARE_MCP_KEY_VAULT_FIRST'}
$acl=Get-Acl -LiteralPath $dir
if(-not $acl.AreAccessRulesProtected){throw 'PRIVATE_DIRECTORY_ACL_REQUIRED'}
foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($sid.Value,$system.Value)){throw 'PRIVATE_DIRECTORY_EXCESS_ACL'}}
if((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'PRIVATE_DIRECTORY_REPARSE_POINT'}
if(-not (Test-Path -LiteralPath $file)){
  if(-not $Import){Write-Output 'MCP_PRIVATE_OWNER_PROFILE_MISSING';exit 2}
  Write-Host 'Only NEW private project ubxqqhveaitnsdeicjva (legalhub-mcp-private).'
  Write-Host 'Existing database password is sealed locally with CurrentUser DPAPI.'
  Write-Host 'No CRM connection, password reset, cloud env change or MCP activation.'
  $secure=Read-Host 'Enter the SAVED private-project database password (hidden)' -AsSecureString
  if($secure.Length -lt 12){throw 'PRIVATE_PASSWORD_TOO_SHORT'}
  $password=[Net.NetworkCredential]::new('',$secure).Password
  $value=[ordered]@{version=1;projectRef='ubxqqhveaitnsdeicjva';database='postgres';binding='6253674572a05ecdd395d63245656049521a09fbe8e4b29fbd1f064d76d7f0b1';poolerHost='aws-1-eu-west-1.pooler.supabase.com';poolerUser='postgres.ubxqqhveaitnsdeicjva';directHost='db.ubxqqhveaitnsdeicjva.supabase.co';directUser='postgres';password=$password;purpose='new-private-synthetic-TLS-backup-only';productionCrmAccess=$false}
  $bytes=[Text.Encoding]::UTF8.GetBytes(($value|ConvertTo-Json -Compress))
  try{$sealed=[Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,$scope)}finally{[Array]::Clear($bytes,0,$bytes.Length);$password=$null;$secure.Dispose();$value=$null}
  $stream=[IO.File]::Open($file,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$stream.Write($sealed,0,$sealed.Length)}finally{$stream.Dispose()}
  $privateAcl=[Security.AccessControl.FileSecurity]::new();$privateAcl.SetAccessRuleProtection($true,$false);$privateAcl.SetOwner($sid)
  foreach($identity in @($sid,$system)){$privateAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','Allow'))}
  Set-Acl -LiteralPath $file -AclObject $privateAcl
}
$acl=Get-Acl -LiteralPath $file
if(-not $acl.AreAccessRulesProtected){throw 'PRIVATE_PROFILE_ACL_REQUIRED'}
foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($sid.Value,$system.Value)){throw 'PRIVATE_PROFILE_EXCESS_ACL'}}
$recovered=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$entropy,$scope)
try{$value=[Text.Encoding]::UTF8.GetString($recovered)|ConvertFrom-Json}finally{[Array]::Clear($recovered,0,$recovered.Length)}
if($value.projectRef -ne 'ubxqqhveaitnsdeicjva' -or $value.database -ne 'postgres' -or $value.productionCrmAccess -or $value.poolerHost -ne 'aws-1-eu-west-1.pooler.supabase.com' -or $value.poolerUser -ne 'postgres.ubxqqhveaitnsdeicjva' -or $value.binding -ne '6253674572a05ecdd395d63245656049521a09fbe8e4b29fbd1f064d76d7f0b1'){throw 'PRIVATE_PROFILE_BINDING_REFUSED'}
$value=$null
Write-Output 'MCP_PRIVATE_OWNER_PROFILE_READY encrypted/current-user-only; project=ubxqqhveaitnsdeicjva; no credentials printed'
if($Import){Read-Host 'Saved. Return to Codex and answer Done; press Enter to close'|Out-Null}
