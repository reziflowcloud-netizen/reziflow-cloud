#requires -Version 7
param([string]$PostgresBin='C:\Program Files\PostgreSQL\18\bin',[string]$ReceiptPath)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
. (Join-Path $repo 'scripts/local-maintenance/sql-audit.ps1')
. (Join-Path $PSScriptRoot 'profile-json-fixture.ps1')
$passed=0;$checks=[Collections.Generic.List[object]]::new()
function Check([bool]$Value,[string]$Name){if(-not $Value){throw "SPLIT_V2_FAILED:$Name"};$script:passed++;$script:checks.Add([ordered]@{name=$Name;status='PASS'});Write-Output "PASS $Name"}
function Refuse([scriptblock]$Action,[string]$Name,[string[]]$Codes=@('SPLIT_ROLE_V2_POLICY_UNPROVEN','SPLIT_ROLE_V2_PRIVILEGES_UNPROVEN')){
 try{& $Action|Out-Null}catch{if($_.Exception.Message -cin @($Codes|ForEach-Object {'LMR:'+$_})){Check $true $Name;return};throw};throw "EXPECTED_REFUSAL:$Name"
}
$id=[Guid]::NewGuid().ToString('N').Substring(0,12)
$base=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceSplitV2Tests'
if(-not(Test-Path -LiteralPath $base)){[void](New-Item -ItemType Directory -Path $base);Set-PrivateAcl $base}
Assert-PrivateAcl $base;Assert-NotReparsePoint $base
$root=Assert-ChildPath $base (Join-Path $base $id)
[void](New-Item -ItemType Directory -Path $root);Set-PrivateAcl $root
$marker=Join-Path $root 'split-v2-test-owned.txt';[IO.File]::WriteAllText($marker,$id);Set-PrivateAcl $marker
foreach($folder in @('private','backups')){[void](New-Item -ItemType Directory -Path (Join-Path $root $folder));Set-PrivateAcl (Join-Path $root $folder)}
$config=[pscustomobject]@{targetKind='synthetic';environmentFile=(Join-Path $root 'unused.env');expectedHost='127.0.0.1';expectedApplicationHost='127.0.0.1';privateDirectory=(Join-Path $root 'private');backupDirectory=(Join-Path $root 'backups');postgresBin=$PostgresBin;nodeBin=(Split-Path (Get-Command node.exe -ErrorAction Stop).Source);applicationRole='v2_runtime_qa';splitRolePolicyProfile=[pscustomobject]@{version=2;stage='runtime-reader';runtimeRole='v2_runtime_qa';readerRole='v2_reader_qa';workerRole='v2_worker_qa'}}
$source=$null;$target=$null;$clean=$false;$completed=$false;$version='';$fixturePasswords=@{};$fixture=Join-Path $PSScriptRoot 'split-role-v2'
function Sql([Uri]$Uri,[string]$Text){
 if($Uri.Host -cne '127.0.0.1' -or $Uri.AbsolutePath -notmatch '^/legalhub_runner_'){throw 'SYNTHETIC_TARGET_REQUIRED'}
 $path=Join-Path $config.privateDirectory ('fixture-'+[Guid]::NewGuid().ToString('N')+'.sql')
 [IO.File]::WriteAllText($path,$Text,[Text.UTF8Encoding]::new($false));Set-PrivateAcl $path
 try{[void](Invoke-PostgresTool $config $Uri 'psql.exe' @('-X','-q','-v','ON_ERROR_STOP=1','-f',$path) 'SYNTHETIC_FIXTURE_FAILED')}finally{[IO.File]::Delete($path)}
}
function Provision([Uri]$Uri){
 $password=[Guid]::NewGuid().ToString('N');$script:fixturePasswords[$Uri.Port]=$password
 $sql='REVOKE CREATE ON SCHEMA public FROM PUBLIC; REVOKE CREATE,TEMPORARY ON DATABASE "'+$Uri.AbsolutePath.TrimStart('/')+'" FROM PUBLIC;'
 foreach($name in @('v2_runtime_qa','v2_reader_qa','v2_worker_qa')){$sql+='CREATE ROLE '+$name+" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+$password+"'; GRANT USAGE ON SCHEMA public TO "+$name+';'}
 $spec=Get-SplitRoleContract
 foreach($t in $spec.crud){$sql+='GRANT SELECT,INSERT,UPDATE,DELETE ON public."'+$t+'" TO v2_runtime_qa;'}
 foreach($t in $spec.history){$sql+='GRANT SELECT,INSERT ON public."'+$t+'" TO v2_runtime_qa;'}
 $sql+='GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO v2_runtime_qa;'
 $sql+=[IO.File]::ReadAllText((Join-Path $fixture 'mcp-crm-reader-reviewed.sql')).Replace(':"reader_role"','"v2_reader_qa"')
 Sql $Uri $sql
}
function Cleanup-GrantSql {
 return [IO.File]::ReadAllText((Join-Path $repo 'scripts/security/cleanup-role-profile.sql')).Replace(':"runtime_role"','"v2_runtime_qa"').Replace(':"worker_role"','"v2_worker_qa"').Replace(":'runtime_role'","'v2_runtime_qa'").Replace(":'worker_role'","'v2_worker_qa'")
}
function Capability-Refusal([string]$Change,[string]$Undo,[string]$Name){
 Sql $source.Uri $Change
 try{Refuse {Get-SplitRoleCapabilityDigest $config $source.Uri} $Name}finally{Sql $source.Uri $Undo}
 [void](Get-SplitRoleCapabilityDigest $config $source.Uri)
}
function Policy-Refusal([string]$Change,[string]$Undo,[string]$Name){
 Sql $source.Uri $Change
 try{Refuse {Get-StructureProof $config $source.Uri} $Name}finally{Sql $source.Uri $Undo}
}
try{
 Assert-SplitRoleProfile $config.splitRolePolicyProfile
 Check ($config.splitRolePolicyProfile.version -is [int]) 'native Int32 v2 profile accepted without general coercion'
 $config=Read-SyntheticJsonProfileConfig $config 'splitRolePolicyProfile' (ConvertTo-Json -InputObject $config.splitRolePolicyProfile -Compress)
 Check ($config.splitRolePolicyProfile.version -is [long]) 'actual persisted JSON v2 version is Int64 and remains uncoerced'
 Assert-SplitRoleProfile $config.splitRolePolicyProfile
 Check $true 'real Read-MaintenanceConfig JSON v2 profile accepted'
 $template='{"version":__VERSION__,"stage":"runtime-reader","runtimeRole":"v2_runtime_qa","readerRole":"v2_reader_qa","workerRole":"v2_worker_qa"}'
 foreach($value in @('"2"','2.0','true','false','null','0','1','3','9223372036854775807')){
  $wrong=Read-SyntheticJsonProfileConfig $config 'splitRolePolicyProfile' ($template.Replace('__VERSION__',$value))
  Refuse {Assert-SplitRoleProfile $wrong.splitRolePolicyProfile} ('persisted v2 JSON version refuses '+$value) @('SPLIT_ROLE_V2_PROFILE_UNPROVEN')
 }
 Assert-SplitRoleSourcePins;Check $true 'exact #66 migration bytes and role SQL plus fixed manifest/runtime policy source pins'
 foreach($rel in @('prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql','scripts/security/cleanup-role-profile.sql','scripts/local-maintenance/split-role-v2-contract.json','tests/local-maintenance/split-role-v2/crm-runtime-rls-profile.sql','tests/local-maintenance/split-role-v2/mcp-crm-reader-reviewed.sql')){
  $path=Join-Path $repo $rel;$original=[IO.File]::ReadAllBytes($path)
  try{[IO.File]::WriteAllBytes($path,($original+[Text.Encoding]::UTF8.GetBytes('--drift')));Refuse {Assert-SplitRoleSourcePins} ('source pin drift refused '+$rel) @('SPLIT_ROLE_V2_SOURCE_DRIFT')}
  finally{[IO.File]::WriteAllBytes($path,$original)}
 }
 foreach($kind in @('extra-key','role-conflict','stage')){
  $bad=$config.splitRolePolicyProfile.PSObject.Copy()
  if($kind -ceq 'extra-key'){$bad|Add-Member -NotePropertyName extra -NotePropertyValue 'unsafe'}
  elseif($kind -ceq 'role-conflict'){$bad.workerRole=$bad.runtimeRole}else{$bad.stage='automatic'}
  Refuse {Assert-SplitRoleProfile $bad} ('closed profile refuses '+$kind) @('SPLIT_ROLE_V2_PROFILE_UNPROVEN')
 }
 $source=New-DisposableCluster $config ('v2source'+$id)
 $version=Invoke-ReadOnlyQuery $config $source.Uri 'SHOW server_version' 'SYNTHETIC_VERSION_FAILED'
 # Recreate the actual released migration schema, never data copied from a service.
 $schema='CREATE TABLE public."_prisma_migrations"(id varchar(36) NOT NULL PRIMARY KEY,checksum varchar(64) NOT NULL,finished_at timestamptz,migration_name varchar(255) NOT NULL,logs text,rolled_back_at timestamptz,started_at timestamptz NOT NULL DEFAULT now(),applied_steps_count integer NOT NULL DEFAULT 0);'
 foreach($dir in @(Get-ChildItem (Join-Path $repo 'prisma/migrations') -Directory|Sort-Object Name)){
  if($dir.Name -ceq '20261215000100_document_cleanup_outbox'){continue}
  $schema+="`n"+[IO.File]::ReadAllText((Join-Path $dir.FullName 'migration.sql'))+"`n"
 }
 Sql $source.Uri $schema
 $baseline=Get-Content (Join-Path $fixture 'crm-rls-baseline.json') -Raw|ConvertFrom-Json
 $rls='';foreach($t in $baseline.tables){$rls+='ALTER TABLE public."'+$t+'" ENABLE ROW LEVEL SECURITY;'};Sql $source.Uri $rls
 Sql $source.Uri ([IO.File]::ReadAllText((Join-Path $fixture 'crm-runtime-rls-profile.sql')).Replace(":'runtime_role'","'v2_runtime_qa'"))
 Sql $source.Uri ([IO.File]::ReadAllText((Join-Path $repo 'tests/fixtures/analytics-reader-policy-reviewed.sql')).Replace(":'reader_role'","'v2_reader_qa'"))
 Provision $source.Uri
 $before=Get-StructureFingerprint $config $source.Uri
 [void](Get-SplitRoleCapabilityDigest $config $source.Uri)
 Check $true 'actual #62 schema exact runtime31 plus reader7 and restricted three-role capabilities accepted'
 $without=$config.PSObject.Copy();$without.PSObject.Properties.Remove('splitRolePolicyProfile')
 Refuse {Get-StructureProof $without $source.Uri} 'no-profile still refuses runtime policies' @('STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN')
 $v1=$without.PSObject.Copy();$v1|Add-Member -NotePropertyName analyticsReaderPolicyProfile -NotePropertyValue ([pscustomobject]@{version=1;readerRole='v2_reader_qa'})
 Refuse {Get-StructureProof $v1 $source.Uri} 'unchanged v1 still refuses runtime policies' @('STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN')
 $conflict=$config.PSObject.Copy();$conflict|Add-Member -NotePropertyName analyticsReaderPolicyProfile -NotePropertyValue ([pscustomobject]@{version=1;readerRole='v2_reader_qa'})
 Refuse {Get-StructureProof $conflict $source.Uri} 'two policy profiles refuse' @('POLICY_PROFILE_CONFLICT')
 $bad=$config.PSObject.Copy();$bad.applicationRole='v2_reader_qa'
 Refuse {Get-StructureProof $bad $source.Uri} 'reader cannot become app input' @('SPLIT_ROLE_V2_APPLICATION_ROLE_MISMATCH')
 $migration=Join-Path $repo 'prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql'
 Refuse {Test-MigrationSql $migration} 'exact outbox migration still denied without opt-in v2 audit' @('SQL_DOLLAR_QUOTE_UNSUPPORTED')
 $audit=Test-MigrationSql $migration $config.splitRolePolicyProfile
 Check ($audit.Sha256 -ceq '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138' -and $audit.CreatedSequences.Count -eq 0 -and $audit.StatementCount -eq 6) 'separate v2 exact-byte migration audit contains no role/grant provisioning'
 $changed=Join-Path $root 'changed-migration.sql';[IO.File]::WriteAllText($changed,([IO.File]::ReadAllText($migration)+'--mutated'),[Text.UTF8Encoding]::new($false))
 Refuse {Test-MigrationSql $changed $config.splitRolePolicyProfile} 'migration append drift not allowed by closed audit' @('SQL_DOLLAR_QUOTE_UNSUPPORTED')
 Sql $source.Uri 'CREATE ROLE anon NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE ROLE service_role NOLOGIN;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;'
 Sql $source.Uri ([IO.File]::ReadAllText($migration))
 Refuse {Get-StructureProof $config $source.Uri} 'new outbox needs separate explicit postmigration profile'
 $config.splitRolePolicyProfile.stage='split-outbox'
 $config=Read-SyntheticJsonProfileConfig $config 'splitRolePolicyProfile' (ConvertTo-Json -InputObject $config.splitRolePolicyProfile -Compress)
 Refuse {Get-StructureProof $config $source.Uri} 'outbox without separately provisioned policies refuses'
 Sql $source.Uri (Cleanup-GrantSql)
 [void](Get-StructureFingerprint $config $source.Uri);$roleDigest=Get-SplitRoleCapabilityDigest $config $source.Uri
 Check ($config.splitRolePolicyProfile.version -is [long]) 'actual exact outbox migration and separately provisioned policy3/capability profile accepted from persisted JSON'
 Refuse {Test-MigrationSql $migration $config.splitRolePolicyProfile} 'postmigration profile refuses pending outbox reapplication' @('SPLIT_ROLE_V2_MIGRATION_STAGE_CONFLICT')
 Policy-Refusal 'ALTER POLICY cleanup_runtime_enqueue ON public."DocumentCleanupJob" WITH CHECK(true);' ('ALTER POLICY cleanup_runtime_enqueue ON public."DocumentCleanupJob" WITH CHECK(CURRENT_USER=''v2_runtime_qa'' AND "organizationId"=current_setting(''legalhub.cleanup_organization'',true) AND status=''pending'' AND attempts=0 AND "leaseUntil" IS NULL AND "leaseToken" IS NULL AND "lastError" IS NULL AND length("encryptedPayload")>0);') 'broadened enqueue predicate denied'
 Policy-Refusal 'ALTER POLICY legalhub_runtime_v1 ON public."Case" USING(true);' 'ALTER POLICY legalhub_runtime_v1 ON public."Case" USING(CURRENT_USER=''v2_runtime_qa'');' 'broadened runtime predicate denied'
 Policy-Refusal 'ALTER POLICY cleanup_worker_select ON public."DocumentCleanupJob" TO v2_worker_qa;' 'ALTER POLICY cleanup_worker_select ON public."DocumentCleanupJob" TO PUBLIC;' 'role-OID-dependent policy denied'
 Policy-Refusal 'ALTER TABLE public."DocumentCleanupJob" NO FORCE ROW LEVEL SECURITY;' 'ALTER TABLE public."DocumentCleanupJob" FORCE ROW LEVEL SECURITY;' 'outbox FORCE RLS drift denied'
 Policy-Refusal 'CREATE POLICY unknown_policy ON public."Lead" USING(false);' 'DROP POLICY unknown_policy ON public."Lead";' 'additional policy denied'
 Policy-Refusal 'ALTER TABLE public."CaseStatus" DISABLE ROW LEVEL SECURITY;' 'ALTER TABLE public."CaseStatus" ENABLE ROW LEVEL SECURITY;' 'CaseStatus RLS drift denied'
 Capability-Refusal 'GRANT DELETE ON public."StatusHistory" TO v2_runtime_qa;' 'REVOKE DELETE ON public."StatusHistory" FROM v2_runtime_qa;' 'history DELETE privilege denied'
 Capability-Refusal 'GRANT UPDATE("organizationId") ON public."DocumentCleanupJob" TO v2_worker_qa;' 'REVOKE UPDATE("organizationId") ON public."DocumentCleanupJob" FROM v2_worker_qa;' 'worker identity-column mutation privilege denied'
 Capability-Refusal 'GRANT SELECT ON public."DocumentCleanupJob" TO v2_runtime_qa;' 'REVOKE SELECT ON public."DocumentCleanupJob" FROM v2_runtime_qa;' 'web outbox SELECT privilege denied'
 Capability-Refusal 'GRANT SELECT ON public."Lead" TO v2_worker_qa;' 'REVOKE SELECT ON public."Lead" FROM v2_worker_qa;' 'worker CRM privilege denied'
 Capability-Refusal 'GRANT CREATE ON SCHEMA public TO v2_runtime_qa;' 'REVOKE CREATE ON SCHEMA public FROM v2_runtime_qa;' 'schema CREATE privilege denied'
 Capability-Refusal ('GRANT CREATE ON DATABASE "'+$source.Database+'" TO v2_worker_qa;') ('REVOKE CREATE ON DATABASE "'+$source.Database+'" FROM v2_worker_qa;') 'database CREATE privilege denied'
 Capability-Refusal 'ALTER ROLE v2_worker_qa NOLOGIN;' 'ALTER ROLE v2_worker_qa LOGIN;' 'non-login worker capability refused'
 Capability-Refusal 'CREATE ROLE v2_extra_qa NOLOGIN;GRANT v2_extra_qa TO v2_runtime_qa;' 'REVOKE v2_extra_qa FROM v2_runtime_qa;DROP ROLE v2_extra_qa;' 'additional role membership denied'
 Capability-Refusal 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO PUBLIC;' 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM PUBLIC;' 'applicable PUBLIC future-table grants denied'
 Capability-Refusal 'GRANT SELECT ON public."User" TO v2_reader_qa;' ('REVOKE SELECT ON public."User" FROM v2_reader_qa;'+[IO.File]::ReadAllText((Join-Path $fixture 'mcp-crm-reader-reviewed.sql')).Replace(':"reader_role"','"v2_reader_qa"')) 'reader whole User table SELECT denied'
 Capability-Refusal 'GRANT SELECT(password) ON public."User" TO v2_reader_qa;' 'REVOKE SELECT(password) ON public."User" FROM v2_reader_qa;' 'reader password column SELECT denied'
 Capability-Refusal 'ALTER TABLE public."Lead" ADD COLUMN readerUnexpectedField text;GRANT SELECT(readerUnexpectedField) ON public."Lead" TO v2_reader_qa;' 'REVOKE SELECT(readerUnexpectedField) ON public."Lead" FROM v2_reader_qa;ALTER TABLE public."Lead" DROP COLUMN readerUnexpectedField;' 'reader unreviewed new column SELECT denied'
 Capability-Refusal 'ALTER ROLE v2_reader_qa BYPASSRLS;' 'ALTER ROLE v2_reader_qa NOBYPASSRLS;' 'reader BYPASSRLS drift denied'
 Capability-Refusal 'GRANT DELETE ON public."DocumentCleanupJob" TO v2_worker_qa;' 'REVOKE DELETE ON public."DocumentCleanupJob" FROM v2_worker_qa;' 'worker outbox DELETE denied'
 Capability-Refusal 'GRANT SELECT ON public."DocumentCleanupJob" TO PUBLIC;' 'REVOKE SELECT ON public."DocumentCleanupJob" FROM PUBLIC;' 'PUBLIC outbox grant denied'
 Capability-Refusal 'GRANT SELECT ON public."DocumentCleanupJob" TO anon;' 'REVOKE SELECT ON public."DocumentCleanupJob" FROM anon;' 'managed API outbox grant denied'
 Capability-Refusal 'GRANT SELECT ON SEQUENCE public."Employee_id_seq" TO v2_runtime_qa;' 'REVOKE SELECT ON SEQUENCE public."Employee_id_seq" FROM v2_runtime_qa;' 'unreviewed sequence privilege denied'
 $captured=Invoke-ReadOnlyQuery $config $source.Uri (Get-SplitRoleCapabilitySql $config.splitRolePolicyProfile) 'SYNTHETIC_CAPS_FAILED'|ConvertFrom-Json
 $captured.columns=@($captured.columns|Select-Object -Skip 1)
 Refuse {Assert-SplitRoleCapabilities $captured $config.splitRolePolicyProfile} 'truncated column capability proof denied'
 Refuse {Assert-SequencePermissionAssumptions $config $source.Uri @([pscustomobject]@{audit=[pscustomobject]@{CreatedSequences=@('SyntheticNewSequence')}}) 'restore_admin' 'v2_runtime_qa'} 'split owner/application new-sequence guard unchanged' @('SEQUENCE_PERMISSION_UNPROVEN_DIFFERENT_ROLE')
 $application=[UriBuilder]::new($source.Uri);$application.UserName='v2_runtime_qa';$application.Password=$fixturePasswords[$source.Uri.Port]
 $identity=Get-DatabaseIdentityState $config $source.Uri
 $appState=Get-ApplicationRoleState $config $application.Uri $identity
 Check ($appState.role -ceq 'v2_runtime_qa' -and $appState.splitRoleDigest -ceq $roleDigest) 'actual app input retains physical identity and role capability binding'
 $holder=Start-ExportedSnapshot $config $source.Uri
 try{$before=Get-StructureFingerprint $config $source.Uri $holder.Id;$data=Get-RepresentativeFingerprints $config $source.Uri @{} $holder.Id;$backup=New-PrivateBackup $config $source.Uri $id $holder.Id}finally{Stop-ExportedSnapshot $holder}
 $target=New-DisposableCluster $config ('v2target'+$id)
 Restore-DisposableBackup $config $target $backup
 Assert-StructureEqual $before (Get-StructureFingerprint $config $target.Uri)
 Compare-RepresentativeFingerprints $data (Get-RepresentativeFingerprints $config $target.Uri)
 Check $true 'actual exported snapshot public no-owner/no-ACL restore preserves data policies RLS routine and structure'
 Refuse {Get-SplitRoleCapabilityDigest $config $target.Uri} 'public restore alone cannot attest roles or grants'
 Provision $target.Uri
 $beforeConflict=Invoke-ReadOnlyQuery $config $target.Uri (Get-SplitRoleCapabilitySql $config.splitRolePolicyProfile) 'SYNTHETIC_CAPS_FAILED'
 Refuse {Sql $target.Uri ('BEGIN;'+(Cleanup-GrantSql)+'COMMIT;')} 'existing restored policy conflicts refuse without dropping policies' @('SYNTHETIC_FIXTURE_FAILED')
 $afterConflict=Invoke-ReadOnlyQuery $config $target.Uri (Get-SplitRoleCapabilitySql $config.splitRolePolicyProfile) 'SYNTHETIC_CAPS_FAILED'
 Check ($beforeConflict -ceq $afterConflict) 'failed transactional policy provisioning preserves every prior ACL capability'
 Assert-StructureEqual $before (Get-StructureFingerprint $config $target.Uri)
 # pg_restore already brought policies; restore ACLs separately on this owned test
 # cluster, never by dropping policies or copying a Production grant dump.
 Sql $target.Uri 'GRANT INSERT ON public."DocumentCleanupJob" TO v2_runtime_qa;GRANT SELECT ON public."DocumentCleanupJob" TO v2_worker_qa;GRANT UPDATE("encryptedPayload",status,attempts,"notBefore","leaseUntil","leaseToken","lastError","updatedAt") ON public."DocumentCleanupJob" TO v2_worker_qa;'
 Check ((Get-SplitRoleCapabilityDigest $config $target.Uri) -ceq $roleDigest) 'separate exact synthetic role provisioning attests restored capabilities without source credentials'
 Sql $target.Uri 'ALTER POLICY cleanup_worker_update ON public."DocumentCleanupJob" WITH CHECK(true);'
 Refuse {Get-StructureProof $config $target.Uri} 'restored-policy drift still refuses'
 $completed=$true
 Write-Output ("SPLIT_ROLE_V2_POSTGRES_PASS count="+$passed+" version="+$version)
}finally{
 if($target){Stop-DisposableCluster $config $target};if($source){Stop-DisposableCluster $config $source}
 [void](Assert-ChildPath $base $root);Assert-NotReparsePoint $root;Assert-PrivateAcl $root
 if([IO.File]::ReadAllText($marker) -cne $id){throw 'CLEANUP_MARKER_MISMATCH'}
 $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($root)
 while($stack.Count){foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())){ $attrs=[IO.File]::GetAttributes($entry);if($attrs -band [IO.FileAttributes]::ReparsePoint){throw 'CLEANUP_REPARSE_FORBIDDEN'};if($attrs -band [IO.FileAttributes]::Directory){$stack.Push($entry)} }}
 Remove-Item -LiteralPath $root -Recurse -Force
 if(Test-Path -LiteralPath $root){throw 'CLEANUP_FAILED'};$clean=$true
 Write-Output 'SPLIT_ROLE_V2_SYNTHETIC_CLEANUP_VERIFIED'
 if($ReceiptPath){$receipt=[ordered]@{event='SPLIT_ROLE_V2_LOCAL_RESULTS';version=1;status=$(if($completed){'PASS'}else{'FAIL'});source='62a6e7b218799b1822ca856bbd44232e0f167a8a';postgres=$version;checks=@($checks);passed=$passed;ownedClusterStopped=$clean;productionConnections=0;installedRunnerChanged=$false;activationAuthorized=$false};[IO.File]::WriteAllText($ReceiptPath,($receipt|ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))}
}
