param(
  [ValidateSet('SelfTest','Export','Verify','Restore')][string]$Mode='SelfTest',
  [string]$VaultDirectory=(Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221'),
  [string]$ArchivePath,
  [string]$ToolDirectory=(Join-Path $env:LOCALAPPDATA 'LegalHubMcp/release-20261221/recovery-tool/age')
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'WINDOWS_EXPORT_OPERATOR_REQUIRED'}
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
$utf8=[Text.UTF8Encoding]::new($false,$true)
$plain=$null;$restored=$null;$unexpected=$null;$cipher=$null;$readback=$null;$secure=$null;$confirm=$null
function Assert-Private([string]$Path){
  $item=Get-Item -LiteralPath $Path
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'RECOVERY_REPARSE_REFUSED'}
  $acl=Get-Acl -LiteralPath $Path
  if($item.PSIsContainer -and -not $acl.AreAccessRulesProtected){throw 'RECOVERY_VAULT_ACL_REFUSED'}
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
    if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -notin @($sid,'S-1-5-18')){throw 'RECOVERY_EXCESS_ACL_REFUSED'}
  }
}
function Assert-Tools {
  $pins=@{'age.exe'='9524968F96E3295FF5366C722AA60270E6833F3E4F6886660558FBA34FC377A7';'age-plugin-batchpass.exe'='949325CAFA2088F946BE21631AF0C12D021367B9011EC7BAC541426B50DF6D3B'}
  foreach($name in $pins.Keys){
    $path=Join-Path $ToolDirectory $name
    if((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'RECOVERY_TOOL_REPARSE_REFUSED'}
    if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $pins[$name]){throw 'RECOVERY_OFFICIAL_TOOL_HASH_REFUSED'}
  }
}
function Invoke-Age([byte[]]$InputBytes,[string]$Password,[bool]$Decrypt){
  $start=[Diagnostics.ProcessStartInfo]::new((Join-Path $ToolDirectory 'age.exe'))
  $start.UseShellExecute=$false;$start.CreateNoWindow=$true
  $start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
  $start.Environment.Clear()
  foreach($entry in [Environment]::GetEnvironmentVariables().GetEnumerator()){
    if($entry.Key -match '^(systemroot|windir|temp|tmp|localappdata|userprofile)$'){$start.Environment[$entry.Key]=[string]$entry.Value}
  }
  # Password is ephemeral child environment only: never arguments, history, file or output.
  $start.Environment['PATH']=$ToolDirectory
  $start.Environment['AGE_PASSPHRASE']=$Password
  $start.ArgumentList.Add($(if($Decrypt){'-d'}else{'-e'}))
  $start.ArgumentList.Add('-j');$start.ArgumentList.Add('batchpass')
  $child=[Diagnostics.Process]::Start($start)
  $output=[IO.MemoryStream]::new()
  try{
    $copy=$child.StandardOutput.BaseStream.CopyToAsync($output)
    $errors=$child.StandardError.ReadToEndAsync()
    $child.StandardInput.BaseStream.Write($InputBytes,0,$InputBytes.Length)
    $child.StandardInput.Close()
    if(-not $child.WaitForExit(60000)){$child.Kill($true);throw 'RECOVERY_TOOL_TIMEOUT'}
    $null=$copy.GetAwaiter().GetResult();$null=$errors.GetAwaiter().GetResult()
    if($child.ExitCode -ne 0){throw 'RECOVERY_DECRYPT_OR_ENCRYPT_REFUSED'}
    if($output.Length -gt 262144){throw 'RECOVERY_PAYLOAD_BOUND_REFUSED'}
    return ,$output.ToArray()
  }finally{
    $start.Environment.Clear();$child.Dispose()
    $segment=[ArraySegment[byte]]::new([byte[]]::new(0))
    if($output.TryGetBuffer([ref]$segment)){[Array]::Clear($segment.Array,0,$segment.Array.Length)}
    $output.Dispose()
  }
}
function Read-Record([string]$Name,[string]$Purpose){
  $path=Join-Path $VaultDirectory $Name;Assert-Private $path
  $raw=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$utf8.GetBytes($Purpose),$scope)
  try{return $utf8.GetString($raw)|ConvertFrom-Json}finally{[Array]::Clear($raw,0,$raw.Length)}
}
function Get-Bundle {
  Assert-Private $VaultDirectory
  $keys=Read-Record 'keys.dpapi' 'LegalHubMcp/keyvault/v1'
  if($keys.version -ne 1 -or [Convert]::FromBase64String($keys.MCP_PRIVATE_KEY).Length -ne 32){throw 'RECOVERY_KEY_CONTRACT_REFUSED'}
  $bundle=[ordered]@{format=1;purpose='LegalHub MCP host-loss recovery';keys=$keys;records=@()}
  foreach($record in @(
    @('service-identities.pending.dpapi','LegalHubMcp/service-identities/v1'),
    @('pilot-approval.dpapi','LegalHubMcp/pilot-approval/v1'),
    @('deployment-manifest.dpapi','LegalHubMcp/deployment-manifest/v1')
  )){
    if(Test-Path -LiteralPath (Join-Path $VaultDirectory $record[0])){
      $bundle.records+=[ordered]@{kind=$record[0];value=(Read-Record $record[0] $record[1])}
    }
  }
  return ,$utf8.GetBytes(($bundle|ConvertTo-Json -Depth 20 -Compress))
}
function Assert-Equal([byte[]]$Left,[byte[]]$Right){
  if(-not [Security.Cryptography.CryptographicOperations]::FixedTimeEquals($Left,$Right)){throw 'RECOVERY_SOURCE_MISMATCH'}
}
function Read-RecoveryPassphrase([bool]$ConfirmPassword){
  for($attempt=0;$attempt -lt 3;$attempt++){
    $entry=$null;$confirmation=$null;$candidate=$null;$repeated=$null
    try{
      $entry=Read-Host 'Пароль восстановления: минимум 32 символа (ввод скрыт)' -AsSecureString
      $candidate=[Net.NetworkCredential]::new('',$entry).Password
      if($candidate.Length -lt 32){
        Write-Host 'Пароль слишком короткий. Нужно минимум 32 символа. Повторите ввод; лучше использовать 8 случайных слов.'
        continue
      }
      if($ConfirmPassword){
        $confirmation=Read-Host 'Повторите тот же пароль (ввод скрыт)' -AsSecureString
        $repeated=[Net.NetworkCredential]::new('',$confirmation).Password
        if($candidate -cne $repeated){
          Write-Host 'Пароли не совпадают. Введите пароль и подтверждение заново.'
          continue
        }
      }
      return $candidate
    }finally{
      if($null -ne $entry){$entry.Dispose()}
      if($null -ne $confirmation){$confirmation.Dispose()}
      $candidate=$null;$repeated=$null
    }
  }
  Write-Host 'Три попытки ввода не прошли проверку. Архив не создан. Запустите файл ещё раз.'
  throw 'RECOVERY_PASSPHRASE_ATTEMPTS_EXHAUSTED'
}
function Restore-Bundle([byte[]]$Bytes){
  $bundle=$utf8.GetString($Bytes)|ConvertFrom-Json
  if($bundle.format -ne 1 -or $bundle.purpose -ne 'LegalHub MCP host-loss recovery' -or $bundle.keys.version -ne 1 -or [Convert]::FromBase64String($bundle.keys.MCP_PRIVATE_KEY).Length -ne 32){throw 'RECOVERY_BUNDLE_REFUSED'}
  $purposes=@{'keys.dpapi'='LegalHubMcp/keyvault/v1';'service-identities.pending.dpapi'='LegalHubMcp/service-identities/v1';'pilot-approval.dpapi'='LegalHubMcp/pilot-approval/v1';'deployment-manifest.dpapi'='LegalHubMcp/deployment-manifest/v1'}
  $records=[ordered]@{'keys.dpapi'=$bundle.keys}
  if(@($bundle.records).Count -gt 3){throw 'RECOVERY_RECORD_BOUND_REFUSED'}
  foreach($record in $bundle.records){
    if($record.kind -eq 'keys.dpapi' -or -not $purposes.ContainsKey($record.kind) -or $records.Contains($record.kind)){throw 'RECOVERY_RECORD_KIND_REFUSED'}
    $records[$record.kind]=$record.value
  }
  $target=[IO.Path]::GetFullPath($VaultDirectory)
  $base=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'LegalHubMcp'))
  if([IO.Path]::GetDirectoryName($target) -ne $base -or [IO.Path]::GetFileName($target) -notmatch '^restore-[a-f0-9]{32}$'){throw 'RECOVERY_FRESH_RESTORE_TARGET_REQUIRED'}
  if(Test-Path -LiteralPath $target){throw 'RECOVERY_RESTORE_TARGET_EXISTS_NO_OVERWRITE'}
  $null=New-Item -ItemType Directory -Path $target
  $newAcl=[Security.AccessControl.DirectorySecurity]::new();$newAcl.SetAccessRuleProtection($true,$false)
  $owner=[Security.Principal.WindowsIdentity]::GetCurrent().User;$newAcl.SetOwner($owner)
  foreach($identity in @($owner,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))){$newAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))}
  Set-Acl -LiteralPath $target -AclObject $newAcl;Assert-Private $target
  foreach($name in $records.Keys){
    $raw=$utf8.GetBytes(($records[$name]|ConvertTo-Json -Depth 20 -Compress))
    try{
      $sealed=[Security.Cryptography.ProtectedData]::Protect($raw,$utf8.GetBytes($purposes[$name]),$scope)
      $path=Join-Path $target $name
      $stream=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
      try{$stream.Write($sealed,0,$sealed.Length)}finally{$stream.Dispose()}
      $check=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$utf8.GetBytes($purposes[$name]),$scope)
      try{Assert-Equal $raw $check}finally{[Array]::Clear($check,0,$check.Length)}
      if($name -eq 'keys.dpapi'){
        $backup=[IO.File]::Open((Join-Path $target 'keys.backup.dpapi'),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try{$backup.Write($sealed,0,$sealed.Length)}finally{$backup.Dispose()}
      }
    }finally{[Array]::Clear($raw,0,$raw.Length)}
  }
}
try{
  Assert-Tools
  if($Mode -eq 'SelfTest'){
    $plain=$utf8.GetBytes('{"purpose":"synthetic recovery format check","noRealKeys":true}')
    $password=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(36))
    $cipher=Invoke-Age $plain $password $false
    $restored=Invoke-Age $cipher $password $true
    Assert-Equal $plain $restored
    $denied=$false
    try{$unexpected=Invoke-Age $cipher ($password+'different') $true;[Array]::Clear($unexpected,0,$unexpected.Length)}catch{$denied=$true}
    if(-not $denied){throw 'RECOVERY_WRONG_PASSPHRASE_ACCEPTED'}
    Write-Output 'MCP_PORTABLE_RECOVERY_SELFTEST_PASS synthetic only; no real export or off-machine claim'
    exit 0
  }
  if(-not $ArchivePath -or [IO.Path]::GetExtension($ArchivePath) -ne '.age'){throw 'RECOVERY_ARCHIVE_PATH_REQUIRED'}
  $full=[IO.Path]::GetFullPath($ArchivePath)
  if($Mode -eq 'Export'){
    # Export into the already protected vault first. Remote transfer is a separate owner decision.
    $parent=[IO.Path]::GetDirectoryName($full)
    if($parent -ne [IO.Path]::GetFullPath($VaultDirectory)){throw 'RECOVERY_EXPORT_PRIVATE_VAULT_REQUIRED'}
    Assert-Private $parent
    if(Test-Path -LiteralPath $full){throw 'RECOVERY_ARCHIVE_EXISTS_NO_OVERWRITE'}
  }elseif((Get-Item -LiteralPath $full).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'RECOVERY_ARCHIVE_REPARSE_REFUSED'}
  Write-Host 'Пароль восстановления: минимум 32 символа, лучше 8 независимо выбранных случайных слов.'
  Write-Host 'Храните пароль на бумаге отдельно от архива и компьютера. Не отправляйте его в чат.'
  $password=Read-RecoveryPassphrase ($Mode -eq 'Export')
  if($Mode -eq 'Export'){
    $plain=Get-Bundle
    $cipher=Invoke-Age $plain $password $false
    $restored=Invoke-Age $cipher $password $true
    Assert-Equal $plain $restored
    $stream=[IO.File]::Open($full,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$stream.Write($cipher,0,$cipher.Length);$stream.Flush($true)}finally{$stream.Dispose()}
    $readback=[IO.File]::ReadAllBytes($full);Assert-Equal $cipher $readback
    $receipt=[ordered]@{event='MCP_PORTABLE_EXPORT_PASS';utc=[DateTime]::UtcNow.ToString('o');cipherSHA256=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant();ageVersion='1.4.0';plaintextFilesWritten=0;localReadback=$true;offMachineCustodyVerified=$false}
  }elseif($Mode -eq 'Verify'){
    $cipher=[IO.File]::ReadAllBytes($full)
    if($cipher.Length -gt 262144){throw 'RECOVERY_ARCHIVE_SIZE_REFUSED'}
    $restored=Invoke-Age $cipher $password $true
    $plain=Get-Bundle;Assert-Equal $plain $restored
    $receipt=[ordered]@{event='MCP_PORTABLE_SOURCE_MATCH_PASS';utc=[DateTime]::UtcNow.ToString('o');cipherSHA256=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant();plaintextFilesWritten=0;ownerMustConfirmCustody=$true;hostLossRehearsalClaimed=$false}
  }else{
    $cipher=[IO.File]::ReadAllBytes($full)
    if($cipher.Length -gt 262144){throw 'RECOVERY_ARCHIVE_SIZE_REFUSED'}
    $restored=Invoke-Age $cipher $password $true
    Restore-Bundle $restored
    $receipt=[ordered]@{event='MCP_PORTABLE_RESTORE_PASS';utc=[DateTime]::UtcNow.ToString('o');cipherSHA256=(Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant();plaintextFilesWritten=0;freshCurrentUserVault=$true;originalDpapiSourceRead=$false;cloudChanges=$false;integrationActivated=$false}
  }
  Assert-Private $VaultDirectory
  $receiptPath=Join-Path $VaultDirectory ('recovery-receipt-'+[guid]::NewGuid().ToString('N')+'.json')
  $receiptStream=[IO.File]::Open($receiptPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$receiptBytes=$utf8.GetBytes(($receipt|ConvertTo-Json));$receiptStream.Write($receiptBytes,0,$receiptBytes.Length)}finally{$receiptStream.Dispose()}
  $receipt|ConvertTo-Json -Compress
}catch{
  if($Mode -eq 'SelfTest'){Write-Output ('SELFTEST_REFUSED type='+$_.Exception.GetType().Name+' line='+$_.InvocationInfo.ScriptLineNumber)}
  # Fixed errors only: never emit process stderr, payloads, passwords or source values.
  Write-Error 'MCP_PORTABLE_RECOVERY_REFUSED; archive or custody not verified'
  exit 1
}finally{
  foreach($name in @('plain','restored','unexpected','cipher','readback')){
    $value=Get-Variable -Name $name -ValueOnly -ErrorAction SilentlyContinue
    if($value -is [byte[]]){[Array]::Clear($value,0,$value.Length)}
  }
  $password=$null;$second=$null
  foreach($name in @('secure','confirm')){$value=Get-Variable -Name $name -ValueOnly -ErrorAction SilentlyContinue;if($value -is [Security.SecureString]){$value.Dispose()}}
}
