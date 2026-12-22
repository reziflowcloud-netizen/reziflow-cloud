#requires -Version 7
param([string]$PostgresBin='C:\Program Files\PostgreSQL\18\bin')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
. (Join-Path $repo 'scripts/local-maintenance/sql-audit.ps1')
$passed=0
function Assert-Test([bool]$Value,[string]$Name){if(-not $Value){throw "CRM_CONTRACT_FAILED:$Name"};$script:passed++;Write-Output "PASS $Name"}
function Expect-Block([scriptblock]$Action,[string]$Name,[string]$Code='STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'){
  try{& $Action|Out-Null}catch{if($_.Exception.Message -ceq ('LMR:'+$Code)){Assert-Test $true $Name;return};throw};throw "EXPECTED_BLOCK:$Name"
}
$id=[Guid]::NewGuid().ToString('N').Substring(0,12)
$base=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceCrmPolicyTests'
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
  $source=New-DisposableCluster $config ('crmpolicysource'+$id)
  $legacy=Get-Content -LiteralPath (Join-Path $repo 'tests/fixtures/crm-rls-baseline.json') -Raw|ConvertFrom-Json
  $fixture='CREATE ROLE runtime_contract_qa NOLOGIN; CREATE ROLE reader_contract_qa NOLOGIN; CREATE ROLE worker_contract_qa NOLOGIN;'
  foreach($name in @($legacy.tables)+@('NotificationPreference')){
    if($name -cnotmatch '^[A-Za-z_][A-Za-z0-9_]*$'){throw 'UNSAFE_FIXTURE_TABLE'}
    $fixture+='CREATE TABLE public."'+$name+'"(id integer);'
    if($name -cin $legacy.tables){$fixture+='ALTER TABLE public."'+$name+'" ENABLE ROW LEVEL SECURITY;'}
  }
  $migration=[IO.File]::ReadAllText((Join-Path $repo 'prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql'))
  Invoke-FixtureSql $source.Uri ($fixture+"`n"+$migration)
  [void](Get-StructureProof $config $source.Uri)
  Assert-Test $true 'observed 32-table no-policy RLS baseline remains provable without enabling any new profile'
  $runtime=[IO.File]::ReadAllText((Join-Path $repo 'scripts/security/crm-runtime-rls-profile.sql')).Replace(":'runtime_role'","'runtime_contract_qa'")
  $reader=[IO.File]::ReadAllText((Join-Path $repo 'scripts/security/crm-analytics-reader-rls-profile.sql')).Replace(":'reader_role'","'reader_contract_qa'")
  $cleanup=[IO.File]::ReadAllText((Join-Path $repo 'scripts/security/cleanup-role-profile.sql')).Replace(':"runtime_role"','"runtime_contract_qa"').Replace(":'runtime_role'","'runtime_contract_qa'").Replace(':"worker_role"','"worker_contract_qa"').Replace(":'worker_role'","'worker_contract_qa'")
  Invoke-FixtureSql $source.Uri ("BEGIN;`n"+$runtime+"`n"+$reader+"`n"+$cleanup+"`nCOMMIT;")
  Expect-Block {Get-StructureProof $config $source.Uri} 'new policies stay blocked without explicit protected contracts'
  $config|Add-Member -NotePropertyName crmPolicyProfile -NotePropertyValue ([pscustomobject]@{version=1;runtimeRole='runtime_contract_qa';readerRole='reader_contract_qa'})
  $config|Add-Member -NotePropertyName cleanupPolicyProfile -NotePropertyValue ([pscustomobject]@{version=1;runtimeRole='runtime_contract_qa';workerRole='worker_contract_qa'})
  $before=Get-StructureFingerprint $config $source.Uri
  Assert-Test $true 'exact 31 runtime +7 column-reader +3 outbox policies accepted with existing RLS unchanged'
  foreach($change in @(
    @('ALTER POLICY legalhub_reader_v1 ON public."Lead" USING(true);','ALTER POLICY legalhub_reader_v1 ON public."Lead" USING(CURRENT_USER=''reader_contract_qa'');','broader reader predicate'),
    @('ALTER POLICY legalhub_runtime_v1 ON public."Lead" WITH CHECK(true);','ALTER POLICY legalhub_runtime_v1 ON public."Lead" WITH CHECK(CURRENT_USER=''runtime_contract_qa'');','broader runtime check'),
    @('ALTER POLICY legalhub_reader_v1 ON public."Lead" TO reader_contract_qa;','ALTER POLICY legalhub_reader_v1 ON public."Lead" TO PUBLIC;','role-OID-dependent policy'),
    @('ALTER TABLE public."Lead" DISABLE ROW LEVEL SECURITY;','ALTER TABLE public."Lead" ENABLE ROW LEVEL SECURITY;','disabled legacy RLS'),
    @('CREATE POLICY unexpected ON public."_prisma_migrations" USING(false);','DROP POLICY unexpected ON public."_prisma_migrations";','unknown migration-table policy'),
    @('DROP POLICY legalhub_runtime_v1 ON public."Lead";','CREATE POLICY legalhub_runtime_v1 ON public."Lead" FOR ALL TO PUBLIC USING(CURRENT_USER=''runtime_contract_qa'') WITH CHECK(CURRENT_USER=''runtime_contract_qa'');','missing runtime policy'))){
    Invoke-FixtureSql $source.Uri $change[0]
    Expect-Block {Get-StructureProof $config $source.Uri} $change[2]
    Invoke-FixtureSql $source.Uri $change[1]
  }
  $backup=New-PrivateBackup $config $source.Uri $id
  $target=New-DisposableCluster $config ('crmpolicytarget'+$id)
  Restore-DisposableBackup $config $target $backup
  Assert-StructureEqual $before (Get-StructureFingerprint $config $target.Uri)
  Assert-Test $true 'actual public-only no-owner/no-ACL restore preserves all 41 policy definitions without source roles'
  $count=Invoke-ReadOnlyQuery $config $target.Uri "SELECT count(*) FROM pg_policy WHERE polrelid='public._prisma_migrations'::regclass" 'MIGRATION_RLS_FIXTURE_FAILED'
  Assert-Test ([int]$count -eq 0) 'migration metadata stays RLS-enabled without an application policy'
  Write-Output "CRM_POLICY_POSTGRES_PASS count=$passed"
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
