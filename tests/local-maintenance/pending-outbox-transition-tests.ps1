#requires -Version 7
param([string]$PostgresBin='C:\Program Files\PostgreSQL\18\bin',[string]$ReceiptPath,[string]$CutoverScript,[string]$CutoverDependencyRoot)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
. (Join-Path $repo 'scripts/local-maintenance/sql-audit.ps1')
. (Join-Path $repo 'scripts/local-maintenance/plan.ps1')
. (Join-Path $PSScriptRoot 'frozen-source-fixture.ps1')
. (Join-Path $PSScriptRoot 'cutover-safe-receipt.ps1')
$id=[Guid]::NewGuid().ToString('N').Substring(0,12)
$base=Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceTransitionTests'
if(-not(Test-Path -LiteralPath $base)){[void][IO.Directory]::CreateDirectory($base);Set-PrivateAcl $base}
Assert-NotReparsePoint $base;Assert-PrivateAcl $base
$root=Assert-ChildPath $base (Join-Path $base $id)
[void][IO.Directory]::CreateDirectory($root);Set-PrivateAcl $root
$marker=Join-Path $root 'transition-test-owned.txt';[IO.File]::WriteAllText($marker,$id);Set-PrivateAcl $marker
foreach($name in @('owner','runner-private','backups','cutover')){[void][IO.Directory]::CreateDirectory((Join-Path $root $name));Set-PrivateAcl (Join-Path $root $name)}
$ownerConfig=[pscustomobject]@{targetKind='synthetic';environmentFile=(Join-Path $root 'owner.env');expectedHost='127.0.0.1';expectedApplicationHost='127.0.0.1';privateDirectory=(Join-Path $root 'owner');backupDirectory=(Join-Path $root 'backups');postgresBin=$PostgresBin;nodeBin=(Split-Path (Get-Command node.exe).Source);applicationRole='transition_runtime_qa'}
$config=$null;$source=$null;$completed=$false;$clean=$false;$version='';$passed=0;$checks=[Collections.Generic.List[object]]::new();$cutoverResults=[Collections.Generic.List[object]]::new()
$schemaApplied=$false;$postProfileReady=$false;$policyConflictRollbackVerified=$false
$runtimeName='transition_runtime_qa';$readerName='transition_reader_qa';$workerName='transition_worker_qa'
$pending='20261215000100_document_cleanup_outbox'
$fixture=Join-Path $PSScriptRoot 'split-role-v2'
$runner=Join-Path $repo 'scripts/local-maintenance/runner.ps1'
$configPath=Join-Path $root 'runner.json'
$head=(& git -C $repo rev-parse HEAD).Trim()
function Check([bool]$Value,[string]$Name){if(-not $Value){throw ('TRANSITION_CHECK_FAILED:'+ $Name)};$script:passed++;$script:checks.Add([ordered]@{name=$Name;status='PASS'});Write-Output ('PASS '+$Name)}
function Sql([string]$Text) {
  $path=Join-Path $root ('sql-'+[Guid]::NewGuid().ToString('N')+'.sql')
  [IO.File]::WriteAllText($path,$Text,[Text.UTF8Encoding]::new($false));Set-PrivateAcl $path
  try{[void](Invoke-PostgresTool $ownerConfig $source.Uri 'psql.exe' @('-X','-q','-v','ON_ERROR_STOP=1','-f',$path) 'TRANSITION_FIXTURE_SQL_FAILED')}
  finally{[IO.File]::Delete($path)}
}
function Save-Config([object]$Value=$config) {
  [IO.File]::WriteAllText($configPath,(ConvertTo-Json -InputObject $Value -Depth 15),[Text.UTF8Encoding]::new($false));Set-PrivateAcl $configPath
}
function Run-Runner([string]$Action,[string]$InputText='',[string]$ExpectedCode='',[string]$Plan='',[string]$Commit=$head,[string]$Reference='SYNTHETIC_8000262052') {
  $info=[Diagnostics.ProcessStartInfo]::new((Join-Path $PSHOME 'pwsh.exe'))
  $info.WorkingDirectory=$repo;$info.UseShellExecute=$false;$info.CreateNoWindow=$true
  $info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
  $info.Environment.Clear()
  foreach($key in @('SystemRoot','WINDIR','PATH','TEMP','TMP','APPDATA','LOCALAPPDATA','USERPROFILE','PATHEXT','COMSPEC')){if([Environment]::GetEnvironmentVariable($key)){$info.Environment[$key]=[Environment]::GetEnvironmentVariable($key)}}
  $args=@('-NoProfile','-File',$runner,'-Mode',$Action,'-Synthetic','-ConfigPath',$configPath,'-ApprovedCommit',$Commit)
  if($Action -eq 'Preflight'){$args+=@('-ExpectedMigrations',$pending)}
  if($Action -eq 'NoMigration'){$args=@('-NoProfile','-File',$runner,'-Mode','Preflight','-Synthetic','-NoMigration','-ConfigPath',$configPath,'-ApprovedCommit',$Commit)}
  if($Plan){$args+=@('-PlanPath',$Plan)}
  if($Reference){$args+=@('-ApprovalReference',$Reference)}
  foreach($a in $args){$info.ArgumentList.Add($a)}
  $p=[Diagnostics.Process]::Start($info)
  try {
    $out=$p.StandardOutput.ReadToEndAsync();$err=$p.StandardError.ReadToEndAsync()
    if($InputText){$p.StandardInput.WriteLine($InputText)};$p.StandardInput.Close()
    if(-not $p.WaitForExit(900000)){ $p.Kill($true);throw 'TRANSITION_RUNNER_TIMEOUT' }
    $text=$out.GetAwaiter().GetResult();$errorText=$err.GetAwaiter().GetResult()
    if($ExpectedCode) {
      if($p.ExitCode -eq 0 -or ($text+$errorText) -notmatch ('LOCAL MAINTENANCE BLOCKED: '+[regex]::Escape($ExpectedCode)+'(\r?\n|$)')) {
        [IO.File]::WriteAllText((Join-Path $root 'unexpected-runner-output.txt'),$text+$errorText)
        $m=[regex]::Match($text+$errorText,'LOCAL MAINTENANCE BLOCKED: ([A-Z0-9_]+)');throw ('TRANSITION_EXPECTED_REFUSAL:'+ $ExpectedCode+':actual='+$m.Groups[1].Value+':'+([regex]::Match($errorText,'SYNTHETIC DIAGNOSTIC: ([^\r\n]+)').Groups[1].Value)+':'+([regex]::Match($errorText,'SYNTHETIC STACK: ([^\r\n]+)').Groups[1].Value))
      }
    } elseif($p.ExitCode -ne 0) {
      [IO.File]::WriteAllText((Join-Path $root 'unexpected-runner-output.txt'),$text+$errorText)
      $m=[regex]::Match($text+$errorText,'LOCAL MAINTENANCE BLOCKED: ([A-Z0-9_]+)');throw ('TRANSITION_RUNNER_FAILED:'+ $m.Groups[1].Value+':'+([regex]::Match($errorText,'SYNTHETIC DIAGNOSTIC: ([^\r\n]+)').Groups[1].Value)+':'+([regex]::Match($errorText,'SYNTHETIC STACK: ([^\r\n]+)').Groups[1].Value))
    }
    return [pscustomobject]@{code=$p.ExitCode;text=$text}
  }finally{$p.Dispose()}
}
function Check-NoAttempt([object]$Plan,[string]$Name){Check (-not(Test-Path -LiteralPath (Join-Path (Get-PlanDirectory $config) ($Plan.runId+'.attempted')))) $Name}
function Refuse-Config([scriptblock]$Mutation,[string]$Code,[object]$Plan,[string]$Name){
  $backup=$config|ConvertTo-Json -Depth 15
  try{& $Mutation;Save-Config;[void](Run-Runner 'RehearseApply' '' $Code $script:planPath)}
  finally{$script:config=$backup|ConvertFrom-Json;Save-Config}
  Check-NoAttempt $Plan $Name
}
function Invoke-Cutover([string]$Stage) {
  if(-not $CutoverScript){return}
  if(-not $CutoverDependencyRoot){throw 'CUTOVER_DEPENDENCY_ROOT_REQUIRED'}
  $callbackConfig=if($config){$config}else{$ownerConfig}
  $identity=Get-DatabaseIdentityState $callbackConfig $source.Uri
  $binding=Invoke-ReadOnlyQuery $callbackConfig $source.Uri 'SELECT encode(sha256(convert_to(s.system_identifier::text||'':''||d.oid::text,''UTF8'')),''hex'') FROM pg_control_system() s CROSS JOIN pg_database d WHERE d.datname=current_database()' 'CUTOVER_TARGET_BINDING_FAILED'
  $info=[Diagnostics.ProcessStartInfo]::new((Join-Path $callbackConfig.nodeBin 'node.exe'));$info.UseShellExecute=$false;$info.CreateNoWindow=$true
  $info.WorkingDirectory=$repo;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true;$info.Environment.Clear()
  foreach($key in @('SystemRoot','WINDIR','PATH','TEMP','TMP','APPDATA','LOCALAPPDATA','USERPROFILE','PATHEXT','COMSPEC')){if([Environment]::GetEnvironmentVariable($key)){$info.Environment[$key]=[Environment]::GetEnvironmentVariable($key)}}
  $vars=@{TRANSITION_QA_CUTOVER='owned-local-synthetic-only';TRANSITION_QA_STAGE=$Stage;TRANSITION_QA_OWNER_URL=$source.Uri.AbsoluteUri;TRANSITION_QA_RUNTIME_URL=$runtimeUri.AbsoluteUri;TRANSITION_QA_WORKER_URL=$workerUri.AbsoluteUri;TRANSITION_QA_PRIVATE_ROOT=(Join-Path $root 'cutover');TRANSITION_QA_RECEIPT_PATH=(Join-Path $root ('cutover/'+$Stage+'.json'));TRANSITION_QA_TARGET_BINDING=$binding;TRANSITION_QA_OWNED_DATA_DIRECTORY=$source.Cluster;TRANSITION_QA_POSTGRES_BIN=$PostgresBin;TRANSITION_QA_DEPENDENCY_ROOT=$CutoverDependencyRoot}
  foreach($k in $vars.Keys){$info.Environment[$k]=$vars[$k]}
  $info.ArgumentList.Add([IO.Path]::GetFullPath($CutoverScript));$p=[Diagnostics.Process]::Start($info)
  try{
    $o=$p.StandardOutput.ReadToEndAsync();$e=$p.StandardError.ReadToEndAsync();if(-not $p.WaitForExit(600000)){$p.Kill($true);throw 'CUTOVER_CALLBACK_TIMEOUT'}
    $stdout=$o.GetAwaiter().GetResult();$stderr=$e.GetAwaiter().GetResult()
    $r=$null;$safe=$null;$receipt=Join-Path $root ('cutover/'+$Stage+'.json')
    try{
      if(-not(Test-Path -LiteralPath $receipt -PathType Leaf)){throw 'invalid'}
      Assert-NotReparsePoint $receipt;Assert-PrivateAcl $receipt
      if((Get-Item -LiteralPath $receipt).Length -gt 16384){throw 'invalid'}
      $safe=ConvertTo-CutoverSafeReceipt (Get-Content -LiteralPath $receipt -Raw|ConvertFrom-Json) $Stage
      $r=$safe.Receipt;$cutoverResults.Add($r)
    }catch{
      [IO.File]::WriteAllText((Join-Path $root 'unexpected-cutover.txt'),$stdout+$stderr)
      Write-Output ('CUTOVER_FAILURE_SUMMARY '+([ordered]@{stage=$Stage;status='REFUSED';phase='NO_VALID_RECEIPT'}|ConvertTo-Json -Compress))
      throw 'CUTOVER_RECEIPT_INVALID'
    }
    Write-Output ('CUTOVER_SAFE_SUMMARY '+($safe.Summary|ConvertTo-Json -Compress))
    if($p.ExitCode -ne 0 -or $r.status -cne 'PASS'){
      [IO.File]::WriteAllText((Join-Path $root 'unexpected-cutover.txt'),$stdout+$stderr)
      throw 'CUTOVER_CALLBACK_REFUSED'
    }
  }
  finally{$p.Dispose();$vars.Clear()}
}
try {
  $sourceFiles=@(Assert-ExactOutboxTransitionSource $repo)
  Check ($sourceFiles.Count -eq 56 -and @($sourceFiles|Where-Object {$_ -is [array] -or -not $_.PSObject.Properties['Name']}).Count -eq 0) 'exact transition source returns56 concrete migration rows'
  $source=New-DisposableCluster $ownerConfig ('synthetic_'+$id)
  $version=Invoke-ReadOnlyQuery $ownerConfig $source.Uri 'SHOW server_version' 'TRANSITION_VERSION_FAILED'
  $bootstrap=Join-Path $root 'bootstrap';[void][IO.Directory]::CreateDirectory($bootstrap)
  [void][IO.Directory]::CreateDirectory((Join-Path $bootstrap 'migrations'))
  foreach($path in @('prisma/schema.prisma','prisma/migrations/migration_lock.toml')) {
    $target=if($path -ceq 'prisma/schema.prisma'){Join-Path $bootstrap 'schema.prisma'}else{Join-Path $bootstrap 'migrations/migration_lock.toml'}
    [IO.File]::WriteAllBytes($target,(Get-FixtureGitBytes $repo '672f3cb2301c27ab1a4963cf912dd6378a14a4a0' $path))
  }
  foreach($m in @(Get-MigrationFiles $repo|Where-Object Name -CNE $pending)) {
    $folder=Join-Path $bootstrap ('migrations/'+$m.Name);[void][IO.Directory]::CreateDirectory($folder)
    [IO.File]::WriteAllBytes((Join-Path $folder 'migration.sql'),(Get-ApprovedMigrationBytes $repo $m.Name))
  }
  Invoke-WithIsolatedEnvironment $ownerConfig $source.Uri @{DATABASE_URL=$source.Uri.AbsoluteUri;DIRECT_URL=$source.Uri.AbsoluteUri;CHECKPOINT_DISABLE='1'} {
    $out=@(& (Join-Path $ownerConfig.nodeBin 'node.exe') (Join-Path $repo 'node_modules/prisma/build/index.js') migrate deploy --schema (Join-Path $bootstrap 'schema.prisma') 2>$null)
    if($LASTEXITCODE -ne 0){throw 'TRANSITION_BOOTSTRAP_FAILED'}
  }
  $ledger=@(Get-ProductionLedger $ownerConfig $source.Uri);Check ($ledger.Count -eq 55) 'exact62 database has55 applied, only pinned66 pending'
  $passwords=@{};foreach($name in @($runtimeName,$readerName,$workerName)){$passwords[$name]=[Guid]::NewGuid().ToString('N')}
  $runtimeBuilder=[UriBuilder]::new($source.Uri);$runtimeBuilder.UserName=$runtimeName;$runtimeBuilder.Password=$passwords[$runtimeName];$runtimeUri=$runtimeBuilder.Uri
  $workerBuilder=[UriBuilder]::new($source.Uri);$workerBuilder.UserName=$workerName;$workerBuilder.Password=$passwords[$workerName];$workerUri=$workerBuilder.Uri
  Invoke-Cutover 'before'
  Sql 'REVOKE CREATE ON SCHEMA public FROM PUBLIC;'
  Sql ('REVOKE CREATE,TEMPORARY ON DATABASE "'+$source.Database+'" FROM PUBLIC;')
  foreach($name in @($runtimeName,$readerName,$workerName)) {
    $pw=$passwords[$name]
    Sql ('CREATE ROLE '+$name+" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+$pw+"'; GRANT USAGE ON SCHEMA public TO "+$name+';')
  }
  $spec=Get-SplitRoleContract
  $grants='';foreach($t in $spec.crud){$grants+='GRANT SELECT,INSERT,UPDATE,DELETE ON public."'+$t+'" TO '+$runtimeName+';'}
  foreach($t in $spec.history){$grants+='GRANT SELECT,INSERT ON public."'+$t+'" TO '+$runtimeName+';'}
  $grants+='GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO '+$runtimeName+';'
  Sql $grants
  $baseline=Get-Content (Join-Path $fixture 'crm-rls-baseline.json') -Raw|ConvertFrom-Json
  $rls='';foreach($t in $baseline.tables){$rls+='ALTER TABLE public."'+$t+'" ENABLE ROW LEVEL SECURITY;'};Sql $rls
  Sql ([IO.File]::ReadAllText((Join-Path $fixture 'crm-runtime-rls-profile.sql')).Replace(":'runtime_role'","'"+$runtimeName+"'"))
  $readerSql=[IO.File]::ReadAllText((Join-Path $fixture 'mcp-crm-reader-reviewed.sql')).Replace(':"reader_role"','"'+$readerName+'"').Replace(":'reader_role'","'"+$readerName+"'")
  Sql $readerSql
  Sql ([IO.File]::ReadAllText((Join-Path $repo 'tests/fixtures/analytics-reader-policy-reviewed.sql')).Replace(":'reader_role'","'"+$readerName+"'"))
  $runtimeBuilder=[UriBuilder]::new($source.Uri);$runtimeBuilder.UserName=$runtimeName;$runtimeBuilder.Password=$passwords[$runtimeName];$runtimeUri=$runtimeBuilder.Uri
  $workerBuilder=[UriBuilder]::new($source.Uri);$workerBuilder.UserName=$workerName;$workerBuilder.Password=$passwords[$workerName];$workerUri=$workerBuilder.Uri
  $config=[pscustomobject]@{targetKind='synthetic';environmentFile=(Join-Path $root 'runner.env');expectedHost='127.0.0.1';expectedApplicationHost='127.0.0.1';privateDirectory=(Join-Path $root 'runner-private');backupDirectory=(Join-Path $root 'backups');postgresBin=$PostgresBin;nodeBin=$ownerConfig.nodeBin;applicationRole=$runtimeName;splitRolePolicyProfile=[pscustomobject]@{version=2;stage='runtime-reader';runtimeRole=$runtimeName;readerRole=$readerName;workerRole=$workerName};disposableRehearsal=[pscustomobject]@{version=1;root=$source.Root;runId=$source.RunId}}
  [IO.File]::WriteAllText($config.environmentFile,('DIRECT_URL='+$source.Uri.AbsoluteUri+[Environment]::NewLine+'DATABASE_URL='+$runtimeUri.AbsoluteUri+[Environment]::NewLine),[Text.UTF8Encoding]::new($false));Set-PrivateAcl $config.environmentFile
  Save-Config
  [void](Get-SplitRoleCapabilityDigest $config $source.Uri);Check $true 'restricted pre-stage role profile validates'
  $deniedPassword=[Guid]::NewGuid().ToString('N');$denied=[UriBuilder]::new($source.Uri);$denied.UserName='creator_denied_qa';$denied.Password=$deniedPassword
  Sql ("CREATE ROLE creator_denied_qa LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '"+$deniedPassword+"';")
  $creatorBlocked=$false
  try{[void](Assert-OutboxCreationDefaults $config $denied.Uri)}catch{if($_.Exception.Message -cne 'LMR:OUTBOX_CREATOR_UNFILTERED_PROOF_REQUIRED'){throw};$creatorBlocked=$true}
  finally{Sql 'DROP ROLE creator_denied_qa;'}
  Check ($creatorBlocked -and @(Get-ProductionLedger $config $source.Uri).Count -eq 55 -and @(Get-ChildItem -LiteralPath (Get-PlanDirectory $config) -Filter '*.attempted' -File).Count -eq 0) 'nonexempt maintenance principal refuses before migration or attempted marker'
  Sql 'CREATE ROLE unreviewed_default_qa NOLOGIN; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO unreviewed_default_qa;'
  [void](Run-Runner 'Preflight' '' 'OUTBOX_UNREVIEWED_CREATION_DEFAULT_ACL')
  Sql 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM unreviewed_default_qa; DROP ROLE unreviewed_default_qa;'
  Check $true 'unreviewed creation default refuses before migration'
  [void](Run-Runner 'Preflight')
  $script:planPath=Get-LatestPlanPath $config;$plan=Read-SealedPlan $config $script:planPath
  Check ($plan.executionKind -ceq 'owned_disposable' -and $plan.outboxSchemaBoundary.kind -ceq 'exact66_empty_unprovisioned' -and -not $plan.outboxSchemaBoundary.servingReady) 'genuine candidate preflight sealed exact simulated deny-all poststructure'
  Check-NoAttempt $plan 'preflight creates no attempted marker'
  $originalBypass=Invoke-ReadOnlyQuery $config $source.Uri 'SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=current_user' 'CREATOR_DRIFT_FIXTURE_FAILED'
  if((Invoke-ReadOnlyQuery $config $source.Uri 'SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname=current_user' 'CREATOR_DRIFT_FIXTURE_FAILED') -cne 't' -or $originalBypass -cnotin @('t','f')){throw 'CREATOR_DRIFT_FIXTURE_SUPER_REQUIRED'}
  try{
    Sql ('ALTER ROLE restore_admin '+$(if($originalBypass -ceq 't'){'NOBYPASSRLS'}else{'BYPASSRLS'})+';')
    [void](Run-Runner 'RehearseApply' '' 'STATE_CHANGED_SINCE_PREFLIGHT' $script:planPath)
  }finally{Sql ('ALTER ROLE restore_admin '+$(if($originalBypass -ceq 't'){'BYPASSRLS'}else{'NOBYPASSRLS'})+';')}
  Check-NoAttempt $plan 'post-preflight creator flag drift refuses with the same physical target'
  [void](Run-Runner 'Apply' '' 'SYNTHETIC_APPLY_FORBIDDEN' $script:planPath);Check-NoAttempt $plan 'ordinary Apply synthetic prohibition remains'
  [void](Run-Runner 'RehearseApply' 'WRONG PHRASE' 'INTERACTIVE_CONFIRMATION_FAILED' $script:planPath);Check-NoAttempt $plan 'wrong approval refuses before attempted marker'
  [void](Run-Runner 'RehearseApply' '' 'SEPARATE_APPROVAL_REFERENCE_REQUIRED' $script:planPath $head '');Check-NoAttempt $plan 'missing approval reference refuses'
  Refuse-Config {$config.privateDirectory=$ownerConfig.privateDirectory} 'PATH_OUTSIDE_PRIVATE_ROOT' $plan 'foreign plan directory refuses' # within owned root; no foreign target read
  Refuse-Config {$config.environmentFile='C:\Windows\win.ini'} 'PATH_OUTSIDE_PRIVATE_ROOT' $plan 'outside environment path refuses before read'
  Refuse-Config {$config.privateDirectory='C:\Windows'} 'PATH_OUTSIDE_PRIVATE_ROOT' $plan 'outside private directory refuses before plan or key access'
  Refuse-Config {$config.backupDirectory='C:\Windows'} 'PATH_OUTSIDE_PRIVATE_ROOT' $plan 'outside backup directory refuses'
  Refuse-Config {$config.disposableRehearsal.runId='synthetic_000000000000'} 'OWNED_REHEARSAL_LIFECYCLE_MARKER_MISMATCH' $plan 'wrong lifecycle identity refuses'
  $lifecycle=Join-Path $source.Root 'runner-lifecycle.json';$saved=[IO.File]::ReadAllBytes($lifecycle)
  try{$v=Get-Content $lifecycle -Raw|ConvertFrom-Json;$v.phase='STOP_UNVERIFIED';[IO.File]::WriteAllText($lifecycle,($v|ConvertTo-Json -Compress));[void](Run-Runner 'RehearseApply' '' 'OWNED_REHEARSAL_LIFECYCLE_TARGET_MISMATCH' $script:planPath);Check-NoAttempt $plan 'stale lifecycle refuses'}finally{[IO.File]::WriteAllBytes($lifecycle,$saved)}
  $envSaved=[IO.File]::ReadAllBytes($config.environmentFile)
  try{
    [IO.File]::WriteAllText($config.environmentFile,('DIRECT_URL=postgresql://restore_admin:synthetic@192.0.2.1:55321/'+$source.Database+'?schema=public'+[Environment]::NewLine+'DATABASE_URL='+$runtimeUri.AbsoluteUri+[Environment]::NewLine))
    [void](Run-Runner 'RehearseApply' '' 'ENV_TARGET_MISMATCH_DIRECT_URL' $script:planPath);Check-NoAttempt $plan 'nonloopback target refuses before connection'
  }finally{[IO.File]::WriteAllBytes($config.environmentFile,$envSaved)}
  $pidPath=Join-Path $source.Cluster 'postmaster.pid';$pidSaved=[IO.File]::ReadAllBytes($pidPath)
  try{
    $lines=[IO.File]::ReadAllLines($pidPath);$lines[0]=[string]$PID;[IO.File]::WriteAllLines($pidPath,$lines)
    [void](Run-Runner 'RehearseApply' '' 'OWNED_REHEARSAL_PROCESS_IDENTITY_MISMATCH' $script:planPath);Check-NoAttempt $plan 'wrong live PID refuses before SQL or marker'
  }finally{[IO.File]::WriteAllBytes($pidPath,$pidSaved)}
  try{
    $v=Get-Content $lifecycle -Raw|ConvertFrom-Json;$v.cluster=Join-Path $source.Root 'wrong-data';[IO.File]::WriteAllText($lifecycle,($v|ConvertTo-Json -Compress))
    [void](Run-Runner 'RehearseApply' '' 'OWNED_REHEARSAL_LIFECYCLE_TARGET_MISMATCH' $script:planPath);Check-NoAttempt $plan 'wrong data directory lifecycle refuses'
  }finally{[IO.File]::WriteAllBytes($lifecycle,$saved)}
  [void](Run-Runner 'RehearseApply' '' 'APPROVED_COMMIT_MISMATCH' $script:planPath ('0'*40));Check-NoAttempt $plan 'changed source approval refuses'
  $junction=Join-Path $root 'private-junction'
  try{
    [void](New-Item -ItemType Junction -Path $junction -Target $config.privateDirectory)
    Refuse-Config {$config.privateDirectory=Join-Path $junction 'plans'} 'REPARSE_POINT_FORBIDDEN' $plan 'ancestor junction refuses before key or plan read'
  }finally{if(Test-Path -LiteralPath $junction){[IO.Directory]::Delete($junction)}}
  $foreign=$null;$cfgSaved=$config|ConvertTo-Json -Depth 15
  try{
    $foreign=New-DisposableCluster $ownerConfig ('synthetic_'+[Guid]::NewGuid().ToString('N').Substring(0,12))
    $config.disposableRehearsal.root=$foreign.Root;$config.disposableRehearsal.runId=$foreign.RunId;Save-Config
    [IO.File]::WriteAllText($config.environmentFile,('DIRECT_URL='+$foreign.Uri.AbsoluteUri+[Environment]::NewLine+'DATABASE_URL='+$runtimeUri.AbsoluteUri+[Environment]::NewLine))
    [void](Run-Runner 'RehearseApply' '' 'OWNED_REHEARSAL_PLAN_TARGET_MISMATCH' $script:planPath);Check-NoAttempt $plan 'valid foreign owned target cannot use this sealed plan'
  }finally{$script:config=$cfgSaved|ConvertFrom-Json;[IO.File]::WriteAllBytes($config.environmentFile,$envSaved);Save-Config;if($foreign){Stop-DisposableCluster $ownerConfig $foreign}}
  Sql 'CREATE ROLE unreviewed_default_qa NOLOGIN;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO unreviewed_default_qa;'
  [void](Run-Runner 'RehearseApply' '' 'OUTBOX_UNREVIEWED_CREATION_DEFAULT_ACL' $script:planPath)
  Sql 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT ON TABLES FROM unreviewed_default_qa;DROP ROLE unreviewed_default_qa;'
  Check-NoAttempt $plan 'new default grant after preflight refuses before marker'
  Sql ('ALTER POLICY legalhub_runtime_v1 ON public."Lead" USING(true);')
  [void](Run-Runner 'RehearseApply' '' 'SPLIT_ROLE_V2_POLICY_UNPROVEN' $script:planPath)
  Sql ('ALTER POLICY legalhub_runtime_v1 ON public."Lead" USING(CURRENT_USER='''+$runtimeName+''');')
  Check-NoAttempt $plan 'policy drift refuses before marker'
  Sql ('GRANT DELETE ON public."StatusHistory" TO '+$runtimeName+';')
  [void](Run-Runner 'RehearseApply' '' 'SPLIT_ROLE_V2_PRIVILEGES_UNPROVEN' $script:planPath)
  Sql ('REVOKE DELETE ON public."StatusHistory" FROM '+$runtimeName+';')
  Check-NoAttempt $plan 'history privilege drift refuses without widening approved history grants'
  $phrase=Get-ApprovalPhrase $config $plan
  $applied=Run-Runner 'RehearseApply' $phrase '' $script:planPath
  Check ($applied.text.Contains('APPLIED_SCHEMA_BOUNDARY')) 'actual approved candidate applies exact migration and checks schema boundary'
  $ledger=@(Get-ProductionLedger $config $source.Uri);Check ($ledger.Count -eq 56) 'ledger has56 applied after real owned Apply'
  $schemaApplied=$true
  Check (Test-Path -LiteralPath (Join-Path (Get-PlanDirectory $config) ($plan.runId+'.attempted'))) 'Runner alone wrote attempted marker during actual Apply'
  $status=Run-Runner 'Status' '' '' $script:planPath
  Check ($status.text.Contains('Outcome=VERIFIED_SCHEMA_ONLY') -and $status.text.Contains('SEPARATE_TRANSACTIONAL_POLICY_WINDOW')) 'offline status preserves verified schema-only outcome and separate serving gate'
  [void](Run-Runner 'RehearseApply' $phrase 'PLAN_ALREADY_ATTEMPTED' $script:planPath);Check $true 'same genuine plan cannot replay'
  [void](Run-Runner 'NoMigration' '' 'SPLIT_ROLE_V2_POLICY_UNPROVEN');Check $true 'stale runtime-reader serving profile refuses new table'
  $preConfigPath=$configPath;$preConfig=($config|ConvertTo-Json -Depth 15)
  $postConfig=$preConfig|ConvertFrom-Json;$postConfig.splitRolePolicyProfile.stage='split-outbox'
  $configPath=Join-Path $root 'post-runner.json';Save-Config $postConfig
  [void](Run-Runner 'NoMigration' '' 'SPLIT_ROLE_V2_POLICY_UNPROVEN');Check $true 'fresh post profile refuses missing policies and rights'
  $configPath=$preConfigPath
  $b=Get-ExactOutboxMigrationBoundary $config $source.Uri $repo $true
  Check (-not $b.servingReady) 'table-present/no-grants boundary is explicit non-serving state'
  Sql 'CREATE ROLE wrong_outbox_owner_qa NOLOGIN;ALTER TABLE public."DocumentCleanupJob" OWNER TO wrong_outbox_owner_qa;'
  $ownerBlocked=$false
  try{Assert-OutboxEmptyDenyAll $config $source.Uri}catch{if($_.Exception.Message -cne 'LMR:OUTBOX_BOUNDARY_NOT_EMPTY_DENY_ALL'){throw};$ownerBlocked=$true}
  Check $ownerBlocked 'unreviewed table owner cannot pass deny-all boundary'
  Sql 'ALTER TABLE public."DocumentCleanupJob" OWNER TO restore_admin;DROP ROLE wrong_outbox_owner_qa;'
  $hiddenPassword=[Guid]::NewGuid().ToString('N')
  Sql ("CREATE ROLE filtered_zero_qa LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+$hiddenPassword+"'; GRANT SELECT ON public."+'"DocumentCleanupJob"'+" TO filtered_zero_qa;")
  $aclBlocked=$false
  try{Assert-OutboxEmptyDenyAll $config $source.Uri}catch{if($_.Exception.Message -cne 'LMR:OUTBOX_BOUNDARY_NOT_EMPTY_DENY_ALL'){throw};$aclBlocked=$true}
  Check $aclBlocked 'unreviewed nonowner grant refuses global deny-all boundary'
  $hidden=[UriBuilder]::new($source.Uri);$hidden.UserName='filtered_zero_qa';$hidden.Password=$hiddenPassword
  Sql 'ALTER TABLE public."DocumentCleanupJob" OWNER TO filtered_zero_qa;'
  $zero=Invoke-ReadOnlyQuery $config $hidden.Uri 'SELECT count(*) FROM public."DocumentCleanupJob"' 'FILTERED_ZERO_FIXTURE_FAILED'
  $blocked=$false
  try{Assert-OutboxEmptyDenyAll $config $hidden.Uri}catch{if($_.Exception.Message -cne 'LMR:OUTBOX_BOUNDARY_NOT_EMPTY_DENY_ALL'){throw};$blocked=$true}
  Check ($zero -ceq '0' -and $blocked) 'RLS-filtered zero cannot prove an empty deny-all table'
  Sql 'ALTER TABLE public."DocumentCleanupJob" OWNER TO restore_admin;REVOKE SELECT ON public."DocumentCleanupJob" FROM filtered_zero_qa;DROP ROLE filtered_zero_qa;'
  $cleanup=[IO.File]::ReadAllText((Join-Path $repo 'scripts/security/cleanup-role-profile.sql')).Replace(':"runtime_role"','"'+$runtimeName+'"').Replace(':"worker_role"','"'+$workerName+'"').Replace(":'runtime_role'","'"+$runtimeName+"'").Replace(":'worker_role'","'"+$workerName+"'")
  Sql ('BEGIN;'+$cleanup+'COMMIT;')
  $config=$postConfig;$configPath=Join-Path $root 'post-runner.json';Save-Config
  [void](Run-Runner 'NoMigration');Check $true 'separate transactional policy installation plus fresh actual post-profile validation passes'
  $postProfileReady=$true
  $caps=Get-SplitRoleCapabilityDigest $config $source.Uri;$structure=Get-StructureFingerprint $config $source.Uri
  try{Sql ('BEGIN;GRANT SELECT ON public."Lead" TO '+$workerName+';'+$cleanup+'COMMIT;');throw 'CONFLICT_WAS_ALLOWED'}
  catch{if($_.Exception.Message -cne 'LMR:TRANSITION_FIXTURE_SQL_FAILED'){throw}}
  Check ((Get-SplitRoleCapabilityDigest $config $source.Uri) -ceq $caps) 'policy conflict transaction rolls back every prefix grant'
  Assert-StructureEqual $structure (Get-StructureFingerprint $config $source.Uri);Check $true 'policy conflict preserves exact structure'
  $policyConflictRollbackVerified=$true
  Invoke-Cutover 'after'
  $completed=$true
  Write-Output ('PENDING_OUTBOX_TRANSITION_PASS count='+$passed+' version='+$version)
} finally {
  if($source){Stop-DisposableCluster $ownerConfig $source}
  Assert-PrivateAcl $root;Assert-NotReparsePoint $root
  if([IO.File]::ReadAllText($marker) -cne $id){throw 'TRANSITION_CLEANUP_MARKER_MISMATCH'}
  $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($root)
  while($stack.Count){foreach($p in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())){$a=[IO.File]::GetAttributes($p);if($a -band [IO.FileAttributes]::ReparsePoint){throw 'TRANSITION_CLEANUP_REPARSE_FORBIDDEN'};if($a -band [IO.FileAttributes]::Directory){$stack.Push($p)}}}
  Remove-Item -LiteralPath $root -Recurse -Force
  if(Test-Path -LiteralPath $root){throw 'TRANSITION_CLEANUP_FAILED'};$clean=$true
  Write-Output 'PENDING_OUTBOX_TRANSITION_CLEANUP_VERIFIED'
  if($ReceiptPath){$result=[ordered]@{event='PENDING_OUTBOX_TRANSITION_LOCAL';status=if($completed){'PASS'}else{'REFUSED'};postgres=$version;checks=@($checks);passed=$passed;source55='672f3cb2301c27ab1a4963cf912dd6378a14a4a0';pendingMigration=$pending;candidate=$head;ownedClusterStopped=$clean;productionConnections=0;installedRunnerChanged=$false;schemaApplied=$schemaApplied;servingProfileInstalledSeparately=$postProfileReady;policyConflictRollbackVerified=$policyConflictRollbackVerified;cutover=@($cutoverResults)};[IO.File]::WriteAllText($ReceiptPath,($result|ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))}
}
