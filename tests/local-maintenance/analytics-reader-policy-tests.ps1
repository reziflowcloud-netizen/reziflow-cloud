#requires -Version 7
param([string]$PostgresBin='C:\Program Files\PostgreSQL\18\bin')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
. (Join-Path $PSScriptRoot 'profile-json-fixture.ps1')
$passed=0
function Check([bool]$Value,[string]$Name){if(-not $Value){throw "READER_POLICY_FAILED:$Name"};$script:passed++;Write-Output "PASS $Name"}
function Refuse([scriptblock]$Action,[string]$Name,[string]$Code='STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'){
  try{& $Action|Out-Null}catch{if($_.Exception.Message -ceq ('LMR:'+$Code)){Check $true $Name;return};throw};throw "EXPECTED_REFUSAL:$Name"
}
$id=[Guid]::NewGuid().ToString('N').Substring(0,12)
$base=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceReaderPolicyTests'
if(-not(Test-Path -LiteralPath $base)){[void](New-Item -ItemType Directory -Path $base);Set-PrivateAcl $base}
Assert-PrivateAcl $base;Assert-NotReparsePoint $base
$root=Assert-ChildPath $base (Join-Path $base $id)
[void](New-Item -ItemType Directory -Path $root);Set-PrivateAcl $root
$marker=Join-Path $root 'reader-test-owned.txt';[IO.File]::WriteAllText($marker,$id);Set-PrivateAcl $marker
foreach($folder in @('private','backups')){[void](New-Item -ItemType Directory -Path (Join-Path $root $folder));Set-PrivateAcl (Join-Path $root $folder)}
$config=[pscustomobject]@{targetKind='synthetic';environmentFile=(Join-Path $root 'unused.env');expectedHost='127.0.0.1';expectedApplicationHost='127.0.0.1';
  privateDirectory=(Join-Path $root 'private');backupDirectory=(Join-Path $root 'backups');postgresBin=$PostgresBin;
  nodeBin=(Split-Path (Get-Command node.exe -ErrorAction Stop).Source);applicationRole='runtime_contract_qa'}
$source=$null;$target=$null
function Sql([Uri]$Uri,[string]$Text){
  if($Uri.Host -cne '127.0.0.1' -or $Uri.AbsolutePath -notmatch '^/legalhub_runner_'){throw 'SYNTHETIC_TARGET_REQUIRED'}
  $path=Join-Path $config.privateDirectory ('fixture-'+[Guid]::NewGuid().ToString('N')+'.sql')
  [IO.File]::WriteAllText($path,$Text,[Text.UTF8Encoding]::new($false));Set-PrivateAcl $path
  try{[void](Invoke-PostgresTool $config $Uri 'psql.exe' @('-X','-q','-v','ON_ERROR_STOP=1','-f',$path) 'SYNTHETIC_FIXTURE_FAILED')}
  finally{[IO.File]::Delete($path)}
}
try{
  $source=New-DisposableCluster $config ('readersource'+$id)
  $tables=@('Organization','User','Lead','Client','Case','Service','Task')
  $fixture='CREATE ROLE runtime_contract_qa NOLOGIN; CREATE ROLE reader_contract_qa NOLOGIN;'
  foreach($name in $tables){$fixture+='CREATE TABLE public."'+$name+'"(id integer); ALTER TABLE public."'+$name+'" ENABLE ROW LEVEL SECURITY;'}
  $fixture+='CREATE TABLE public."_prisma_migrations"(id integer);ALTER TABLE public."_prisma_migrations" ENABLE ROW LEVEL SECURITY;'
  $fixture+='CREATE TABLE public."LeadMessage"(id integer);CREATE TABLE public."NotificationPreference"(id integer);'
  Sql $source.Uri $fixture
  [void](Get-StructureProof $config $source.Uri);Check $true 'no-policy baseline stays accepted'
  $path=Join-Path $repo 'tests/fixtures/analytics-reader-policy-reviewed.sql'
  Check ((Get-Sha256Text ([IO.File]::ReadAllText($path).Replace("`r`n","`n"))) -ceq '7d40442c19f9a3d5963046ceeb0f97a4f93629f7dcabd966940a8c3cd4e83bc3') 'fixture matches reviewed reader-only SQL after EOL normalization'
  $policy=[IO.File]::ReadAllText($path).Replace(":'reader_role'","'reader_contract_qa'")
  Sql $source.Uri $policy
  Refuse {Get-StructureProof $config $source.Uri} 'reader policies rejected without explicit protected contract'
  $config|Add-Member -NotePropertyName analyticsReaderPolicyProfile -NotePropertyValue ([pscustomobject]@{version=1;readerRole='reader_contract_qa'})
  $config=Read-SyntheticJsonProfileConfig $config 'analyticsReaderPolicyProfile' (ConvertTo-Json -InputObject $config.analyticsReaderPolicyProfile -Compress)
  Check ($config.analyticsReaderPolicyProfile.version -is [long]) 'actual persisted JSON v1 version is Int64'
  $before=Get-StructureFingerprint $config $source.Uri;Check $true 'exact seven reader-only policies accepted from real persisted config'
  Check ($config.analyticsReaderPolicyProfile.version -is [long]) 'v1 adapter never mutates the original configured profile'
  $template='{"version":__VERSION__,"readerRole":"reader_contract_qa"}'
  foreach($value in @('"1"','1.0','true','false','null','0','2','9223372036854775807')){
    $wrong=Read-SyntheticJsonProfileConfig $config 'analyticsReaderPolicyProfile' ($template.Replace('__VERSION__',$value))
    Refuse {Get-StructureProof $wrong $source.Uri} ('persisted v1 JSON version refuses '+$value)
  }
  $extra=Read-SyntheticJsonProfileConfig $config 'analyticsReaderPolicyProfile' '{"version":1,"readerRole":"reader_contract_qa","extra":"unsafe"}'
  Refuse {Get-StructureProof $extra $source.Uri} 'v1 adapter preserves unknown keys and refuses them'
  $badRole=Read-SyntheticJsonProfileConfig $config 'analyticsReaderPolicyProfile' '{"version":1,"readerRole":"postgres"}'
  Refuse {Get-StructureProof $badRole $source.Uri} 'v1 JSON adapter retains forbidden-role validation'
  $conflated=$config.PSObject.Copy();$conflated.applicationRole='reader_contract_qa'
  Refuse {Get-StructureProof $conflated $source.Uri} 'reader cannot substitute for application identity' 'ANALYTICS_READER_PROFILE_APPLICATION_ROLE_MISMATCH'
  foreach($bad in @([pscustomobject]@{version=2;readerRole='reader_contract_qa'},[pscustomobject]@{version=1;readerRole='other_reader'},[pscustomobject]@{version=1;readerRole='reader_contract_qa';extra='unsafe'})){
    $wrong=$config.PSObject.Copy();$wrong.analyticsReaderPolicyProfile=$bad
    Refuse {Get-StructureProof $wrong $source.Uri} 'wrong version, role or extra profile key refused'
  }
  foreach($change in @(
    @('ALTER POLICY legalhub_reader_v1 ON public."Lead" USING(true);','ALTER POLICY legalhub_reader_v1 ON public."Lead" USING(CURRENT_USER=''reader_contract_qa'');','broader predicate'),
    @('ALTER POLICY legalhub_reader_v1 ON public."Lead" TO reader_contract_qa;','ALTER POLICY legalhub_reader_v1 ON public."Lead" TO PUBLIC;','role-OID-dependent policy'),
    @('ALTER TABLE public."Lead" DISABLE ROW LEVEL SECURITY;','ALTER TABLE public."Lead" ENABLE ROW LEVEL SECURITY;','disabled RLS'),
    @('ALTER TABLE public."Lead" FORCE ROW LEVEL SECURITY;','ALTER TABLE public."Lead" NO FORCE ROW LEVEL SECURITY;','changed RLS semantics'),
    @('CREATE POLICY unexpected ON public."_prisma_migrations" USING(false);','DROP POLICY unexpected ON public."_prisma_migrations";','unknown migration policy'),
    @('CREATE POLICY legalhub_runtime_v1 ON public."Lead" USING(true);','DROP POLICY legalhub_runtime_v1 ON public."Lead";','unreviewed runtime policy'),
    @('DROP POLICY legalhub_reader_v1 ON public."Lead";','CREATE POLICY legalhub_reader_v1 ON public."Lead" FOR SELECT TO PUBLIC USING(CURRENT_USER=''reader_contract_qa'');','missing reader policy'))){
    Sql $source.Uri $change[0];Refuse {Get-StructureProof $config $source.Uri} $change[2];Sql $source.Uri $change[1]
  }
  Refuse {Assert-SequencePermissionAssumptions $config $source.Uri @([pscustomobject]@{audit=[pscustomobject]@{CreatedSequences=@('SyntheticSequence')}}) 'restore_admin' 'runtime_contract_qa'} 'split owner/runtime new-sequence guard remains closed' 'SEQUENCE_PERMISSION_UNPROVEN_DIFFERENT_ROLE'
  $backup=New-PrivateBackup $config $source.Uri $id
  $target=New-DisposableCluster $config ('readertarget'+$id)
  Restore-DisposableBackup $config $target $backup
  Assert-StructureEqual $before (Get-StructureFingerprint $config $target.Uri)
  Check $true 'actual dump and fresh restore preserve seven policies without source roles'
  $roles=Invoke-ReadOnlyQuery $config $target.Uri "SELECT count(*) FROM pg_roles WHERE rolname IN('runtime_contract_qa','reader_contract_qa')" 'SYNTHETIC_ROLE_CHECK_FAILED'
  Check ([int]$roles -eq 0) 'restore does not install role/grant profile'
  Write-Output "ANALYTICS_READER_POLICY_POSTGRES_PASS count=$passed"
}finally{
  if($target){Stop-DisposableCluster $config $target};if($source){Stop-DisposableCluster $config $source}
  [void](Assert-ChildPath $base $root);Assert-NotReparsePoint $root;Assert-PrivateAcl $root
  if([IO.File]::ReadAllText($marker) -cne $id){throw 'CLEANUP_MARKER_MISMATCH'}
  $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($root)
  while($stack.Count){foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())){
    $attrs=[IO.File]::GetAttributes($entry);if($attrs -band [IO.FileAttributes]::ReparsePoint){throw 'CLEANUP_REPARSE_FORBIDDEN'}
    if($attrs -band [IO.FileAttributes]::Directory){$stack.Push($entry)}
  }}
  Remove-Item -LiteralPath $root -Recurse -Force
  if(Test-Path -LiteralPath $root){throw 'CLEANUP_FAILED'}
  Write-Output 'ANALYTICS_READER_SYNTHETIC_CLEANUP_VERIFIED'
}
