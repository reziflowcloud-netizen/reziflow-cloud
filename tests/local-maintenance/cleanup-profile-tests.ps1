#requires -Version 7
param([string]$PostgresBin='C:\Program Files\PostgreSQL\18\bin')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
. (Join-Path $repo 'scripts/local-maintenance/sql-audit.ps1')
$passed=0
function Assert-Test([bool]$Value,[string]$Name){if(-not $Value){throw "CLEANUP_CONTRACT_FAILED:$Name"};$script:passed++;Write-Output "PASS $Name"}
function Expect-Block([scriptblock]$Action,[string]$Name,[string]$Code='STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'){
  try{& $Action|Out-Null}catch{if($_.Exception.Message -ceq ('LMR:'+$Code)){Assert-Test $true $Name;return};throw};throw "EXPECTED_BLOCK:$Name"
}
$id=[Guid]::NewGuid().ToString('N').Substring(0,12)
$base=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceCleanupProfileTests'
if(-not(Test-Path -LiteralPath $base)){[void](New-Item -ItemType Directory -Path $base);Set-PrivateAcl $base}
Assert-PrivateAcl $base;Assert-NotReparsePoint $base
$root=Assert-ChildPath $base (Join-Path $base $id)
[void](New-Item -ItemType Directory -Path $root);Set-PrivateAcl $root
$marker=Join-Path $root 'cleanup-test-owned.txt';[IO.File]::WriteAllText($marker,$id);Set-PrivateAcl $marker
foreach($folder in @('private','backups')){[void](New-Item -ItemType Directory -Path (Join-Path $root $folder));Set-PrivateAcl (Join-Path $root $folder)}
$config=[pscustomobject]@{targetKind='synthetic';environmentFile=(Join-Path $root 'unused.env');expectedHost='127.0.0.1';expectedApplicationHost='127.0.0.1';
  privateDirectory=(Join-Path $root 'private');backupDirectory=(Join-Path $root 'backups');postgresBin=$PostgresBin;
  nodeBin=(Split-Path (Get-Command node.exe -ErrorAction Stop).Source);applicationRole='runtime_contract_qa'}
$source=$null;$target=$null
function Invoke-FixtureSql([Uri]$Uri,[string]$Sql){
  if($Uri.Host -cne '127.0.0.1' -or $Uri.AbsolutePath -notmatch '^/legalhub_runner_'){throw 'SYNTHETIC_TARGET_REQUIRED'}
  $path=Join-Path $config.privateDirectory ('fixture-'+[Guid]::NewGuid().ToString('N')+'.sql')
  [IO.File]::WriteAllText($path,$Sql,[Text.UTF8Encoding]::new($false));Set-PrivateAcl $path
  try{[void](Invoke-PostgresTool $config $Uri 'psql.exe' @('-X','-q','-v','ON_ERROR_STOP=1','-f',$path) 'SYNTHETIC_FIXTURE_FAILED')}
  finally{[IO.File]::Delete($path)}
}
try{
  $source=New-DisposableCluster $config ('cleanupsource'+$id)
  $migrationPath=Join-Path $repo 'prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql'
  $migration=[IO.File]::ReadAllText($migrationPath)
  $audit=Test-MigrationSql $migrationPath
  Assert-Test ($audit.StatementCount -eq 6 -and @($audit.CreatedSequences).Count -eq 0) 'exact additive migration is sealed; no new-sequence guard bypass'
  $tamperDir=Join-Path $config.privateDirectory '20261215000100_document_cleanup_outbox'
  [void](New-Item -ItemType Directory -Path $tamperDir);Set-PrivateAcl $tamperDir
  $tamperPath=Join-Path $tamperDir 'migration.sql'
  [IO.File]::WriteAllText($tamperPath,($migration+"`n"+'GRANT SELECT ON public."DocumentCleanupJob" TO PUBLIC;'))
  Expect-Block {Test-MigrationSql $tamperPath} 'one added SQL statement invalidates exact contract' 'SQL_DOLLAR_QUOTE_UNSUPPORTED'
  $fixture=@'
CREATE ROLE runtime_contract_qa LOGIN PASSWORD 'synthetic-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE worker_contract_qa NOLOGIN;
CREATE TABLE public."_prisma_migrations"(id integer);
CREATE TABLE public."LeadMessage"(id integer);
CREATE TABLE public."Lead"(id integer);
CREATE TABLE public."Organization"(id integer);
CREATE TABLE public."User"(id integer);
CREATE TABLE public."NotificationPreference"(id integer);
GRANT USAGE ON SCHEMA public TO runtime_contract_qa;
GRANT SELECT ON public."Lead" TO runtime_contract_qa;
'@
  Invoke-FixtureSql $source.Uri ($fixture+"`n"+$migration)
  $policy=[IO.File]::ReadAllText((Join-Path $repo 'scripts/security/cleanup-role-profile.sql'))
  $policy=$policy.Replace(':"runtime_role"','"runtime_contract_qa"').Replace(":'runtime_role'","'runtime_contract_qa'").Replace(':"worker_role"','"worker_contract_qa"').Replace(":'worker_role'","'worker_contract_qa'")
  Invoke-FixtureSql $source.Uri $policy
  Expect-Block {Get-StructureProof $config $source.Uri} 'default still refuses any public policies'
  $profile=[pscustomobject]@{version=1;runtimeRole='runtime_contract_qa';workerRole='worker_contract_qa'}
  $config|Add-Member -NotePropertyName cleanupPolicyProfile -NotePropertyValue $profile
  $before=Get-StructureFingerprint $config $source.Uri
  Assert-Test $true 'exact three-policy closure passes with forced RLS and explicit protected profile'
  $wrong=$config.PSObject.Copy();$wrong.cleanupPolicyProfile=[pscustomobject]@{version=1;runtimeRole='different_qa';workerRole='worker_contract_qa'}
  Expect-Block {Get-StructureProof $wrong $source.Uri} 'profile cannot silently bind a different application login' 'CLEANUP_PROFILE_APPLICATION_ROLE_MISMATCH'
  foreach($change in @(
    @('ALTER POLICY cleanup_worker_select ON public."DocumentCleanupJob" USING(true);','ALTER POLICY cleanup_worker_select ON public."DocumentCleanupJob" USING(CURRENT_USER=''worker_contract_qa'');','broadened predicate'),
    @('ALTER TABLE public."DocumentCleanupJob" NO FORCE ROW LEVEL SECURITY;','ALTER TABLE public."DocumentCleanupJob" FORCE ROW LEVEL SECURITY;','missing force RLS'),
    @('CREATE POLICY extra_policy ON public."Lead" USING(true);','DROP POLICY extra_policy ON public."Lead";','unknown public policy'))){
    Invoke-FixtureSql $source.Uri $change[0]
    Expect-Block {Get-StructureProof $config $source.Uri} $change[2]
    Invoke-FixtureSql $source.Uri $change[1]
  }
  $builder=[UriBuilder]::new($source.Uri);$builder.UserName='runtime_contract_qa';$builder.Password='synthetic-only';$appUri=$builder.Uri
  $ownerState=Get-DatabaseIdentityState $config $source.Uri
  $appState=Get-ApplicationRoleState $config $appUri $ownerState
  Assert-Test ($appState.role -ceq 'runtime_contract_qa' -and $appState.clusterIdentity -ceq $ownerState.clusterIdentity) 'actual restricted login proves cluster identity without an added grant'
  $capBefore=Get-ApplicationCapabilityDigest $config $appUri
  Invoke-FixtureSql $source.Uri 'GRANT UPDATE ON public."Lead" TO runtime_contract_qa;'
  Assert-Test ($capBefore -cne (Get-ApplicationCapabilityDigest $config $appUri)) 'effective role grant drift changes sealed capability digest'
  Invoke-FixtureSql $source.Uri 'REVOKE UPDATE ON public."Lead" FROM runtime_contract_qa;'
  Assert-Test ($capBefore -ceq (Get-ApplicationCapabilityDigest $config $appUri)) 'exact privilege restoration restores digest'
  # Same name/flags/grants, new PostgreSQL principal: invalidate old plans.
  Invoke-FixtureSql $source.Uri @'
DROP OWNED BY runtime_contract_qa;
DROP ROLE runtime_contract_qa;
CREATE ROLE runtime_contract_qa LOGIN PASSWORD 'synthetic-only' NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO runtime_contract_qa;
GRANT SELECT ON public."Lead" TO runtime_contract_qa;
GRANT INSERT ON public."DocumentCleanupJob" TO runtime_contract_qa;
'@
  Assert-Test ($capBefore -cne (Get-ApplicationCapabilityDigest $config $appUri)) 'same-name recreated role invalidates sealed capability identity'
  $backup=New-PrivateBackup $config $source.Uri $id
  $target=New-DisposableCluster $config ('cleanuptarget'+$id)
  Restore-DisposableBackup $config $target $backup
  $after=Get-StructureFingerprint $config $target.Uri
  Assert-StructureEqual $before $after
  Assert-Test $true 'real private pg_dump/restore preserves policy semantics without source-role OIDs or ACL replay'
  $roles=Invoke-ReadOnlyQuery $config $target.Uri "SELECT count(*) FROM pg_roles WHERE rolname IN ('runtime_contract_qa','worker_contract_qa')" 'TEST_ROLE_PROOF_FAILED'
  Assert-Test ([int]$roles -eq 0) 'restored proof needs no broad runtime/worker roles in isolated restore'
  Write-Output "CLEANUP_PROFILE_POSTGRES_PASS count=$passed"
}finally{
  if($target){Stop-DisposableCluster $config $target}
  if($source){Stop-DisposableCluster $config $source}
  [void](Assert-ChildPath $base $root);Assert-NotReparsePoint $root;Assert-PrivateAcl $root
  if([IO.File]::ReadAllText($marker) -cne $id){throw 'CLEANUP_MARKER_MISMATCH'}
  $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($root)
  while($stack.Count){foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())){
    $attrs=[IO.File]::GetAttributes($entry)
    if($attrs -band [IO.FileAttributes]::ReparsePoint){throw 'CLEANUP_REPARSE_FORBIDDEN'}
    if($attrs -band [IO.FileAttributes]::Directory){$stack.Push($entry)}
  }}
  Remove-Item -LiteralPath $root -Recurse -Force
  if(Test-Path -LiteralPath $root){throw 'CLEANUP_FAILED'}
  Write-Output 'CLEANUP_PROFILE_SYNTHETIC_CLEANUP_VERIFIED'
}
