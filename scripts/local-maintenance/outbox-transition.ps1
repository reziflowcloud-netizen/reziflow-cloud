# Exact #62 -> #66 schema-only transition. This never provisions serving roles.
function Test-ExactOutboxPending([object]$State) {
  return @($State.ledger.Pending).Count -eq 1 -and $State.ledger.Pending[0] -ceq '20261215000100_document_cleanup_outbox' -and
    @($State.audits).Count -eq 1 -and $State.audits[0].sha256 -ceq '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138'
}

function Assert-OutboxCreationDefaults([object]$Config,[Uri]$Uri) {
  # The exact migration creates FORCE RLS with no policies. Its creator must be
  # inherently exempt so the independent postcheck can prove an unfiltered
  # empty table. Ownership, pg_control access and monitoring grants do not prove
  # this. Refuse BEFORE simulation/command; never grant a workaround.
  $creator=Invoke-ReadOnlyQuery $Config $Uri @'
SELECT json_build_object('role',current_user,'superuser',rolsuper,'bypassRls',rolbypassrls)::text
FROM pg_catalog.pg_roles WHERE rolname=current_user
'@ 'OUTBOX_CREATOR_PROOF_QUERY_FAILED'|ConvertFrom-Json
  if(-not $creator -or @($creator.PSObject.Properties).Count -ne 3 -or
      -not $creator.PSObject.Properties['role'] -or -not $creator.PSObject.Properties['superuser'] -or -not $creator.PSObject.Properties['bypassRls'] -or
      $creator.role -isnot [string] -or $creator.role.Length -lt 1 -or $creator.role.Length -gt 63 -or
      $creator.superuser -isnot [bool] -or $creator.bypassRls -isnot [bool] -or
      -not ($creator.superuser -or $creator.bypassRls)) {
    Stop-Maintenance 'OUTBOX_CREATOR_UNFILTERED_PROOF_REQUIRED'
  }
  # #66 revokes PUBLIC and the three managed API roles, never arbitrary grantees.
  # Fail before a marker/migration if an owner default could create another ACL.
  $text=Invoke-ReadOnlyQuery $Config $Uri @'
SELECT COALESCE(jsonb_agg(jsonb_build_object('schema',n.nspname,'grantee',r.rolname,
 'public',a.grantee=0,'privilege',a.privilege_type,'grantable',a.is_grantable)
 ORDER BY d.defaclnamespace,a.grantee,a.privilege_type),'[]'::jsonb)::text
FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
LEFT JOIN pg_roles r ON r.oid=a.grantee
WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname=current_user)
 AND d.defaclobjtype='r' AND d.defaclnamespace IN(0,'public'::regnamespace)
 AND a.grantee<>d.defaclrole
'@ 'OUTBOX_DEFAULT_ACL_CHECK_FAILED'
  $rows=@($text|ConvertFrom-Json)
  foreach($row in $rows) {
    if(-not $row.public -and $row.grantee -cnotin @('anon','authenticated','service_role')) {
      Stop-Maintenance 'OUTBOX_UNREVIEWED_CREATION_DEFAULT_ACL'
    }
  }
  # Both flags and the exact current principal are part of the sealed target
  # fingerprint; Apply recomputes this under both locks before its marker.
  return Get-Sha256Text ('exact66-creator-v1|'+(ConvertTo-Json -InputObject $creator -Compress)+'|'+$text)
}

function Assert-ExactOutboxTransitionSource([string]$Repo) {
  Assert-SplitRoleSourcePins
  $all=@(Get-MigrationFiles $Repo)
  if($all.Count -ne 56 -or $all[-1].Name -cne '20261215000100_document_cleanup_outbox' -or
      $all[-1].Sha256 -cne '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138') {
    Stop-Maintenance 'OUTBOX_TRANSITION_SOURCE_SET_UNREVIEWED'
  }
  # Approved Git history fixes the other55 immutable files, not a row-count guess.
  foreach($m in @($all|Select-Object -First 55)) {
    $start=[Diagnostics.ProcessStartInfo]::new((Get-Command git.exe).Source)
    $start.WorkingDirectory=$Repo;$start.UseShellExecute=$false;$start.CreateNoWindow=$true
    $start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    foreach($a in @('cat-file','blob',('672f3cb2301c27ab1a4963cf912dd6378a14a4a0:prisma/migrations/'+$m.Name+'/migration.sql'))){$start.ArgumentList.Add($a)}
    $p=[Diagnostics.Process]::Start($start);$memory=[IO.MemoryStream]::new()
    try {
      $err=$p.StandardError.ReadToEndAsync();$p.StandardOutput.BaseStream.CopyTo($memory);$p.WaitForExit();[void]$err.GetAwaiter().GetResult()
      if($p.ExitCode -ne 0 -or (Get-Sha256Bytes $memory.ToArray()) -cne $m.ApprovedSha256){Stop-Maintenance 'OUTBOX_TRANSITION_BASE_SOURCE_DRIFT'}
    } finally {$memory.Dispose();$p.Dispose()}
  }
  return $all
}

function Get-ExactOutboxMigrationBoundary([object]$Config,[Uri]$Uri,[string]$Repo,[bool]$CheckServingIdentities) {
  $files=@(Assert-ExactOutboxTransitionSource $Repo)
  if($files.Count -ne 56 -or @($files|Where-Object {$_ -is [array] -or -not $_.PSObject.Properties['Name']}).Count -ne 0){
    Stop-Maintenance 'OUTBOX_TRANSITION_SOURCE_ROWS_INVALID'
  }
  $ledger=@(Get-ProductionLedger $Config $Uri)
  [void](Compare-MigrationLedger $files $ledger @())
  if(-not $Config.PSObject.Properties['splitRolePolicyProfile'] -or
      $Config.splitRolePolicyProfile.stage -cne 'runtime-reader') {Stop-Maintenance 'OUTBOX_BOUNDARY_PROFILE_REQUIRED'}
  Assert-SplitRoleProfile $Config.splitRolePolicyProfile
  if($Config.applicationRole -cne $Config.splitRolePolicyProfile.runtimeRole){Stop-Maintenance 'SPLIT_ROLE_V2_APPLICATION_ROLE_MISMATCH'}
  if($Config.PSObject.Properties['analyticsReaderPolicyProfile'] -and $Config.analyticsReaderPolicyProfile){Stop-Maintenance 'POLICY_PROFILE_CONFLICT'}
  Assert-OrdinaryNotNullContract $Config $Uri
  $proof=Invoke-ReadOnlyQuery $Config $Uri (Get-StructureProofSql $Config.applicationRole) 'OUTBOX_BOUNDARY_STRUCTURE_FAILED'|ConvertFrom-Json
  Assert-StructureProofCore $proof $null $Config.splitRolePolicyProfile 'exact66-denyall'
  Assert-OutboxEmptyDenyAll $Config $Uri
  if($CheckServingIdentities) {
    $caps=Invoke-ReadOnlyQuery $Config $Uri (Get-SplitRoleCapabilitySql $Config.splitRolePolicyProfile) 'OUTBOX_BOUNDARY_CAPABILITY_QUERY_FAILED'|ConvertFrom-Json
    Assert-SplitRoleCapabilities $caps $Config.splitRolePolicyProfile $true
  }
  # The same inventory/routine/trigger descriptors as normal fingerprinting.
  $structure=Get-StructureInventoryFingerprint $Config $Uri $proof
  return [pscustomobject]@{version=1;kind='exact66_empty_unprovisioned';structure=$structure;
    migrationSha256='0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138';
    servingReady=$false;capabilitiesChecked=$CheckServingIdentities}
}

function Assert-OutboxEmptyDenyAll([object]$Config,[Uri]$Uri) {
  $unsafe=Invoke-ReadOnlyQuery $Config $Uri @'
SELECT CASE WHEN (SELECT relowner FROM pg_class WHERE oid='public."DocumentCleanupJob"'::regclass)<>(SELECT oid FROM pg_roles WHERE rolname=current_user) THEN -2
 WHEN pg_catalog.row_security_active('public."DocumentCleanupJob"'::regclass) THEN -1 ELSE
 (SELECT count(*) FROM pg_class c CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl,acldefault('r',c.relowner))) a
 WHERE c.oid='public."DocumentCleanupJob"'::regclass AND a.grantee<>c.relowner)
 +(SELECT count(*) FROM pg_attribute x JOIN pg_class c ON c.oid=x.attrelid CROSS JOIN LATERAL aclexplode(x.attacl) a
 WHERE c.oid='public."DocumentCleanupJob"'::regclass AND a.grantee<>c.relowner)
 +(SELECT count(*) FROM public."DocumentCleanupJob") END
'@ 'OUTBOX_BOUNDARY_DENY_ALL_CHECK_FAILED'
  if($unsafe -cne '0'){Stop-Maintenance 'OUTBOX_BOUNDARY_NOT_EMPTY_DENY_ALL'}
}

function Assert-OwnedRehearsalConfigPath([string]$Path) {
  $base=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'LegalHubMaintenanceTransitionTests'))
  $full=Assert-ChildPath $base $Path
  $relative=[IO.Path]::GetRelativePath($base,$full)
  $parts=$relative.Split([IO.Path]::DirectorySeparatorChar)
  if($parts.Count -lt 2 -or $parts[0] -cnotmatch '^[0-9a-f]{12}$'){Stop-Maintenance 'OWNED_REHEARSAL_CONFIG_LOCATION_REQUIRED'}
  $root=Join-Path $base $parts[0]
  foreach($p in @($base,$root)){Assert-NotReparsePoint $p;Assert-PrivateAcl $p}
  [void](Assert-OwnedDescendantPath $root $full)
  Assert-PrivateAcl $full
  $marker=Join-Path $root 'transition-test-owned.txt';Assert-NotReparsePoint $marker;Assert-PrivateAcl $marker
  if([IO.File]::ReadAllText($marker) -cne $parts[0]){Stop-Maintenance 'OWNED_REHEARSAL_ROOT_MARKER_MISMATCH'}
  return $root
}

function Assert-OwnedDescendantPath([string]$Root,[string]$Path) {
  $full=Assert-ChildPath $Root $Path
  $current=[IO.Path]::GetFullPath($Root)
  Assert-NotReparsePoint $current
  foreach($part in [IO.Path]::GetRelativePath($current,$full).Split([IO.Path]::DirectorySeparatorChar)) {
    if(-not $part -or $part -cin @('.','..')){Stop-Maintenance 'OWNED_REHEARSAL_PATH_INVALID'}
    $current=Join-Path $current $part
    Assert-NotReparsePoint $current
  }
  return $full
}

function Assert-OwnedRehearsalConfigScope([string]$ConfigFile) {
  $root=Assert-OwnedRehearsalConfigPath $ConfigFile
  try{$raw=Get-Content -LiteralPath $ConfigFile -Raw|ConvertFrom-Json}catch{Stop-Maintenance 'CONFIG_INVALID_JSON'}
  foreach($field in @('environmentFile','privateDirectory','backupDirectory')) {
    if(-not $raw.PSObject.Properties[$field] -or $raw.$field -isnot [string]){Stop-Maintenance 'OWNED_REHEARSAL_PRIVATE_SCOPE_REQUIRED'}
    $path=Assert-OwnedDescendantPath $root $raw.$field
    Assert-PrivateAcl $path
  }
  if(-not $raw.PSObject.Properties['disposableRehearsal'] -or -not $raw.disposableRehearsal.PSObject.Properties['root']){
    Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_REQUIRED'
  }
  [void](Assert-OwnedDescendantPath $root $raw.disposableRehearsal.root)
  return $root
}

function Assert-OwnedRehearsalConfigObject([object]$Config,[string]$ConfigFile) {
  $root=Assert-OwnedRehearsalConfigScope $ConfigFile
  foreach($field in @('environmentFile','privateDirectory','backupDirectory')) {
    if(-not $Config.PSObject.Properties[$field] -or $Config.$field -isnot [string]){Stop-Maintenance 'OWNED_REHEARSAL_PRIVATE_SCOPE_REQUIRED'}
    $path=Assert-OwnedDescendantPath $root $Config.$field;Assert-PrivateAcl $path
  }
  if(-not $Config.PSObject.Properties['disposableRehearsal'] -or -not $Config.disposableRehearsal.PSObject.Properties['root']){
    Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_REQUIRED'
  }
  [void](Assert-OwnedDescendantPath $root $Config.disposableRehearsal.root)
  return $root
}

function Get-OwnedRehearsalTarget([object]$Config,[Uri]$Uri,[string]$ConfigFile) {
  $testRoot=Assert-OwnedRehearsalConfigObject $Config $ConfigFile
  if($Config.targetKind -cne 'synthetic' -or $Uri.Host -cne '127.0.0.1' -or $Uri.Port -le 1024 -or $Uri.Port -eq 5432 -or
      $Uri.AbsolutePath -cnotmatch '^/legalhub_runner_synthetic_[0-9a-f]{12}$' -or (Test-SessionPoolerMode $Config)) {
    Stop-Maintenance 'OWNED_REHEARSAL_LOOPBACK_TARGET_REQUIRED'
  }
  if(-not $Config.PSObject.Properties['disposableRehearsal']){Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_REQUIRED'}
  $d=$Config.disposableRehearsal
  if(@($d.PSObject.Properties).Count -ne 3 -or
      ($d.version -isnot [int] -and $d.version -isnot [long]) -or $d.version -ne 1 -or
      $d.runId -cnotmatch '^synthetic_[0-9a-f]{12}$'){Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_INVALID'}
  $root=Assert-OwnedDescendantPath $testRoot $d.root
  foreach($p in @($root,(Join-Path $root 'cluster'),(Join-Path $root 'runner-owned.txt'),(Join-Path $root 'runner-lifecycle.json'))){Assert-NotReparsePoint $p;Assert-PrivateAcl $p}
  if([IO.File]::ReadAllText((Join-Path $root 'runner-owned.txt')) -cne $d.runId){Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_MARKER_MISMATCH'}
  $life=Get-Content (Join-Path $root 'runner-lifecycle.json') -Raw|ConvertFrom-Json
  $data=[IO.Path]::GetFullPath((Join-Path $root 'cluster'))
  if($life.runId -cne $d.runId -or [IO.Path]::GetFullPath($life.root) -cne $root -or
      [IO.Path]::GetFullPath($life.cluster) -cne $data -or $life.phase -cne 'DATABASE_CREATED' -or
      $life.port -ne $Uri.Port -or $life.database -cne $Uri.AbsolutePath.TrimStart('/')){
    Stop-Maintenance 'OWNED_REHEARSAL_LIFECYCLE_TARGET_MISMATCH'
  }
  $pidPath=Join-Path $data 'postmaster.pid';Assert-NotReparsePoint $pidPath;Assert-PrivateAcl $pidPath
  $lines=[IO.File]::ReadAllLines($pidPath)
  if($lines.Count -lt 4 -or $lines[0] -cnotmatch '^[0-9]+$' -or
      [IO.Path]::GetFullPath($lines[1]) -cne $data -or [int]$lines[3] -ne $Uri.Port){Stop-Maintenance 'OWNED_REHEARSAL_PID_INVALID'}
  try{$process=Get-Process -Id ([int]$lines[0]) -ErrorAction Stop}catch{Stop-Maintenance 'OWNED_REHEARSAL_PROCESS_MISSING'}
  $exe=[IO.Path]::GetFullPath((Join-Path $Config.postgresBin 'postgres.exe'))
  if([IO.Path]::GetFullPath($process.Path) -cne $exe -or
      [Math]::Abs(($process.StartTime.ToUniversalTime()-[DateTimeOffset]::FromUnixTimeSeconds([long]$lines[2]).UtcDateTime).TotalSeconds) -gt 3){
    Stop-Maintenance 'OWNED_REHEARSAL_PROCESS_IDENTITY_MISMATCH'
  }
  try {
    $listeners=@(Get-NetTCPConnection -State Listen -LocalPort $Uri.Port -ErrorAction Stop |
      Where-Object { $_.LocalAddress -ceq '127.0.0.1' -and $_.OwningProcess -eq [int]$lines[0] })
  } catch {Stop-Maintenance 'OWNED_REHEARSAL_LISTENER_UNVERIFIED'}
  if($listeners.Count -ne 1){Stop-Maintenance 'OWNED_REHEARSAL_LISTENER_UNVERIFIED'}
  $actual=Invoke-ReadOnlyQuery $Config $Uri 'SHOW data_directory' 'OWNED_REHEARSAL_DATA_DIRECTORY_QUERY_FAILED'
  if([IO.Path]::GetFullPath($actual) -cne $data){Stop-Maintenance 'OWNED_REHEARSAL_DATA_DIRECTORY_MISMATCH'}
  $identity=Get-DatabaseIdentityState $Config $Uri
  if($identity.database -cne $life.database -or $identity.role -cne 'restore_admin'){Stop-Maintenance 'OWNED_REHEARSAL_DATABASE_IDENTITY_MISMATCH'}
  $binding=Get-Sha256Text ($root+'|'+$data+'|'+$lines[0]+'|'+$lines[2]+'|'+(Get-TargetFingerprint $Uri $identity))
  return [pscustomobject]@{RunId=$d.runId;Root=$root;Cluster=$data;Port=$Uri.Port;Database=$life.database;Uri=$Uri;Binding=$binding}
}
