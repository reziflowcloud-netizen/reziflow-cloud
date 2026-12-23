param(
  [Parameter(Mandatory = $true)][ValidateSet('Preflight', 'Apply', 'RehearseApply', 'Status', 'Report')][string]$Mode,
  [string]$ApprovedCommit,
  [string[]]$ExpectedMigrations = @(),
  [string]$ConfigPath = (Join-Path $env:LOCALAPPDATA 'LegalHubMaintenance\config.json'),
  [string]$PlanPath,
  [string]$ApprovalReference,
  [ValidateSet('Direct', 'SupabaseSessionPooler')][string]$ConnectionMode = 'Direct',
  [switch]$NoMigration,
  [switch]$Synthetic
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
foreach ($module in @('Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Security',
    'Microsoft.PowerShell.Utility')) {
  Import-Module (Join-Path $PSHOME "Modules/$module/$module.psd1") -ErrorAction Stop
}
. (Join-Path $PSScriptRoot 'core.ps1')
. (Join-Path $PSScriptRoot 'sql-audit.ps1')
. (Join-Path $PSScriptRoot 'plan.ps1')
. (Join-Path $PSScriptRoot 'migration-diagnostics.ps1')

function Assert-OutsideGit([string]$Repo, [string]$Path) {
  $root = [IO.Path]::GetFullPath($Repo).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  if ([IO.Path]::GetFullPath($Path).StartsWith($root,
      [StringComparison]::OrdinalIgnoreCase)) {
    Stop-Maintenance 'PRIVATE_FILE_INSIDE_GIT'
  }
}

function Get-Config([string]$Repo) {
  $ownedRequested = $Mode -eq 'RehearseApply'
  if ($Mode -eq 'RehearseApply') {
    if (-not $Synthetic) { Stop-Maintenance 'OWNED_REHEARSAL_SYNTHETIC_REQUIRED' }
    [void](Assert-OwnedRehearsalConfigScope $ConfigPath)
  }
  if ($Synthetic -and (Test-Path -LiteralPath $ConfigPath -PathType Leaf)) {
    try { $declared = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json } catch { Stop-Maintenance 'CONFIG_INVALID_JSON' }
    if ($declared.PSObject.Properties['disposableRehearsal']) { $ownedRequested=$true; [void](Assert-OwnedRehearsalConfigScope $ConfigPath) }
  }
  $config = Read-MaintenanceConfig $ConfigPath ([bool]$Synthetic)
  if ($ownedRequested -or $config.PSObject.Properties['disposableRehearsal']) { [void](Assert-OwnedRehearsalConfigObject $config $ConfigPath) }
  $selectedMode = if ($ConnectionMode -eq 'SupabaseSessionPooler') {
    'supabase_shared_session_ipv4'
  } else { 'direct' }
  if ((Get-MaintenanceConnectionMode $config) -cne $selectedMode) {
    Stop-Maintenance 'CONNECTION_MODE_NOT_EXPLICITLY_SELECTED'
  }
  foreach ($path in @($ConfigPath, $config.environmentFile, $config.backupDirectory,
      $config.privateDirectory)) {
    Assert-OutsideGit $Repo $path
  }
  if (-not $Synthetic) {
    Assert-OutsideGit $Repo $config.tlsRootCertFile
    Assert-PrivateAcl $config.tlsRootCertFile
  }
  Assert-PrivateAcl $ConfigPath
  Assert-PrivateAcl $config.environmentFile
  Assert-PrivateAcl $config.privateDirectory
  if ($Mode -in @('Apply','RehearseApply')) { Assert-DirectApplyConnection $config }
  if ((Test-SessionPoolerMode $config) -and $Mode -eq 'Preflight') {
    if ($PSVersionTable.PSVersion.Major -lt 7) { Stop-Maintenance 'SESSION_REQUIRES_POWERSHELL_7' }
    Assert-SessionPoolerProfile $config
    Assert-SessionCredentialBinding $config
    Resolve-SessionPoolerIpv4 $config
  }
  return $config
}

function Get-Expected([string[]]$Names) {
  if (@($Names).Count -eq 0) { Stop-Maintenance 'EXPECTED_MIGRATIONS_REQUIRED' }
  $names = @($Names | ForEach-Object { $_.Trim() } | Where-Object { $_ })
  if (@($names).Count -ne @($Names).Count -or
      @($names | Select-Object -Unique).Count -ne @($names).Count) {
    Stop-Maintenance 'EXPECTED_MIGRATIONS_DUPLICATE_OR_EMPTY'
  }
  foreach ($name in $names) {
    if ($name -notmatch '^[0-9]{14}_[a-z0-9_]+$') { Stop-Maintenance 'EXPECTED_MIGRATION_NAME_INVALID' }
  }
  return ,$names
}

function Get-CheckedState([object]$Config, [Uri]$Uri, [string]$Repo,
    [string]$Commit, [string[]]$Expected) {
  [void](Get-GitCheckpoint $Repo $Commit ([bool]$Synthetic))
  Assert-GuardedCommand $Repo
  [void](Assert-PinnedPrismaSchema $Repo)
  $initialSessionIdentity = $null
  if (Test-SessionPoolerMode $Config) {
    $initialSessionIdentity = Get-DatabaseIdentityState $Config $Uri
    Assert-SessionBackendTls $initialSessionIdentity
    Assert-SessionIdentity $initialSessionIdentity $initialSessionIdentity $Config.maintenanceRole
  }
  # Preserve the initial transport/session trust gate. Exact66 then requires an
  # inherently unfiltered creator before broader state, backup or simulation.
  $creationDefaults = if (@($expected).Count -eq 1 -and $expected[0] -ceq '20261215000100_document_cleanup_outbox') {
    Assert-OutboxCreationDefaults $Config $Uri
  } else { '' }
  # Bind the closed routine/trigger contract into the sealed target identity.
  # Both preflight and the existing final Apply rechecks must reject drift.
  $structureProof = Get-StructureProof $Config $Uri
  $structureProofDigest = Get-StructureProofDigest $structureProof
  $migrations = @(Get-MigrationFiles $Repo)
  $ledger = @(Get-ProductionLedger $Config $Uri)
  $ledgerResult = Compare-MigrationLedger $migrations $ledger $Expected
  $audits = @()
  foreach ($name in $Expected) {
    $match = @($migrations | Where-Object Name -eq $name)
    if ($match.Count -ne 1) { Stop-Maintenance 'EXPECTED_MIGRATION_FILE_MISSING' }
    $splitProfile = if ($Config.PSObject.Properties['splitRolePolicyProfile']) { $Config.splitRolePolicyProfile } else { $null }
    $audit = Test-MigrationSql $match[0].Path $splitProfile
    $audits += [pscustomobject]@{ name = $name; sha256 = $match[0].Sha256; audit = $audit }
  }
  $snapshot = Get-DatabaseSnapshot $Config $Uri
  if ($initialSessionIdentity) {
    Assert-SessionIdentity $snapshot $initialSessionIdentity $Config.maintenanceRole
    Assert-SessionBackendTls $snapshot
  }
  $expectedRole = if (Test-SessionPoolerMode $Config) { $Config.maintenanceRole }
    else { [Uri]::UnescapeDataString($Uri.UserInfo.Split(':', 2)[0]) }
  if ($snapshot.database -ne $Uri.AbsolutePath.TrimStart('/') -or
      $snapshot.role -cne $expectedRole) {
    Stop-Maintenance 'CONNECTED_TARGET_MISMATCH'
  }
  $appUri = Get-PreflightApplicationUri $Config ([bool]$Synthetic)
  $appState = Get-ApplicationRoleState $Config $appUri $snapshot
  $indexed = @($audits | ForEach-Object { $_.audit.BlockingIndexTables })
  Assert-LockSafety $Config $Uri $snapshot $indexed
  $transport = if (Test-SessionPoolerMode $Config) {
    Get-Sha256Text (Get-SessionTransportAttestation $Config | ConvertTo-Json -Compress)
  } else { 'direct' }
  $roleContract = if ($appState.PSObject.Properties['splitRoleDigest']) { '|split-role-v2|' + $appState.splitRoleDigest } else { '' }
  return [pscustomobject]@{
    migrations = $migrations
    ledger = $ledgerResult
    audits = $audits
    snapshot = $snapshot
    applicationRole = $appState.role
    fingerprint = Get-Sha256Text ((Get-TargetFingerprint $Uri $snapshot) + '|' +
      $appUri.Host + '|' + $appState.role + '|' + $transport + '|structure-proof-v1|' + $structureProofDigest + $roleContract + $creationDefaults)
  }
}

function Assert-StateEqualsPlan([object]$State, [object]$Plan) {
  if ($State.fingerprint -ne $Plan.targetFingerprint -or
      $State.applicationRole -ne $Plan.applicationRole -or
      $State.ledger.AppliedCount -ne $Plan.appliedCount -or
      (($State.ledger.Pending | Sort-Object) -join '|') -ne
        (($Plan.pending | Sort-Object) -join '|')) {
    Stop-Maintenance 'STATE_CHANGED_SINCE_PREFLIGHT'
  }
  foreach ($migration in $Plan.migrations) {
    $current = @($State.audits | Where-Object name -eq $migration.name)
    if ($current.Count -ne 1 -or $current[0].sha256 -ne $migration.sha256) {
      Stop-Maintenance 'SQL_CHANGED_SINCE_PREFLIGHT'
    }
  }
}

function Get-ReportDirectory([object]$Config) {
  $directory = Join-Path $Config.privateDirectory 'reports'
  if (-not (Test-Path -LiteralPath $directory -PathType Container)) {
    [void](New-Item -ItemType Directory -Path $directory)
    Set-PrivateAcl $directory
  }
  Assert-PrivateAcl $directory
  return $directory
}

function Save-SafeReport([object]$Config, [object]$Report) {
  if ($Report.runId -notmatch '^[0-9a-f]{12}$') { Stop-Maintenance 'REPORT_RUN_ID_INVALID' }
  $path = Join-Path (Get-ReportDirectory $Config) ($Report.runId + '.json')
  $directory = Get-ReportDirectory $Config
  # Preserve both legacy and current interrupted staging evidence.
  if ((Test-Path -LiteralPath (Join-Path $directory ($Report.runId + '.new'))) -or
      @(Get-ChildItem -LiteralPath $directory -Filter ($Report.runId + '.*.new') -Force).Count) {
    Stop-Maintenance 'REPORT_STAGING_EXISTS'
  }
  $temporary = Join-Path $directory ($Report.runId + '.' + [Guid]::NewGuid().ToString('N') + '.new')
  $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $Report -Depth 20))
  if (Test-Path -LiteralPath $path) { Assert-PrivateAcl $path }
  $ownedTemporary = $false
  try {
    # A unique name prevents cleanup from deleting another writer's staging.
    $stream = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew,
      [IO.FileAccess]::Write, [IO.FileShare]::None)
    $ownedTemporary = $true
    try {
      Set-PrivateAcl $temporary
      $stream.Write($bytes, 0, $bytes.Length)
      $stream.Flush($true)
    } finally { $stream.Dispose() }
    Assert-PrivateAcl $temporary
    if ((Get-Sha256Bytes ([IO.File]::ReadAllBytes($temporary))) -cne
        (Get-Sha256Bytes $bytes)) { Stop-Maintenance 'REPORT_CONTENT_MISMATCH' }
    if (Test-Path -LiteralPath $path) {
      # NullString passes a genuine .NET null, not PowerShell's empty string.
      # Same-volume Replace is atomic; no backup or non-atomic fallback.
      [IO.File]::Replace($temporary, $path, [NullString]::Value)
    } else { [IO.File]::Move($temporary, $path) }
    Assert-PrivateAcl $path
    if ((Get-Sha256Bytes ([IO.File]::ReadAllBytes($path))) -cne
        (Get-Sha256Bytes $bytes)) { Stop-Maintenance 'REPORT_CONTENT_MISMATCH' }
  } finally {
    if ($ownedTemporary -and (Test-Path -LiteralPath $temporary)) {
      Assert-NotReparsePoint $temporary
      [IO.File]::Delete($temporary)
    }
  }
  return $path
}

function Get-SafeErrorCode([object]$ErrorRecord) {
  if ($ErrorRecord.Exception.Message -match 'LMR:([A-Z0-9_]+)') { return $Matches[1] }
  return 'UNEXPECTED_ERROR'
}

function Write-Report([object]$Config, [object]$Plan, [string]$Result,
    [string]$Code = '', [string]$Approval = '', [object]$Observed = $null,
    [object]$CommandDiagnostic = $null) {
  $report = [ordered]@{
    version = 1; runId = $Plan.runId; checkedUtc = [DateTime]::UtcNow.ToString('o')
    approvedCommit = $Plan.approvedCommit; plannedPending = @($Plan.pending)
    lastObservedPending = if ($Observed) { @($Observed.Pending) } else { $null }
    lastObservedAppliedCount = if ($Observed) { $Observed.AppliedCount } else { $null }
    lastObservedFailedCount = if ($Observed) { $Observed.FailedCount } else { $null }
    observationUtc = if ($Observed) { [DateTime]::UtcNow.ToString('o') } else { $null }
    preflight = 'PASS'; backup = 'PASS'; restore = $Plan.restore
    simulation = $Plan.localMigration; structure = $Plan.structure
    sequencePermissions = $Plan.sequencePermissions
    oldAppCompatibility = $Plan.oldAppNewDb
    apply = $Result; result = $Result; reasonCode = $Code
    outcome = if ($Result -eq 'APPLIED_SCHEMA_BOUNDARY') { 'VERIFIED_SCHEMA_ONLY' }
      elseif ($Result -eq 'APPLIED') { 'VERIFIED_APPLIED' }
      elseif ($Result -eq 'PREFLIGHT_ONLY') { 'NOT_ATTEMPTED' } else { 'UNKNOWN' }
    approvalReference = $Approval
    nextAction = if ($Result -eq 'APPLIED_SCHEMA_BOUNDARY') { 'SEPARATE_TRANSACTIONAL_POLICY_WINDOW' }
      elseif ($Result -eq 'APPLIED') { 'APPLICATION_SMOKE_AND_INDEPENDENT_REVIEW' }
      elseif ($Result -eq 'PREFLIGHT_ONLY') { 'SEPARATE_OWNER_DECISION_REQUIRED' }
      elseif ($Result -eq 'ATTEMPTED_UNVERIFIED') { 'DIAGNOSE_LEDGER_AND_OUTCOME_NO_RETRY' }
      else { 'DIAGNOSE_NO_RETRY_RERUN_PREFLIGHT_AFTER_REVIEW' }
  }
  if ($CommandDiagnostic) {
    $report.commandDiagnostic = Read-GuardedMigrationDiagnostic @(
      'GUARDED_MIGRATION_DIAGNOSTIC ' + ($CommandDiagnostic | ConvertTo-Json -Compress)) $CommandDiagnostic.exitCode
  }
  return Save-SafeReport $Config $report
}

function Invoke-Preflight([string]$Repo) {
  $config = Get-Config $Repo
  $sessionMode = Test-SessionPoolerMode $config
  if ($sessionMode -and $NoMigration) { Stop-Maintenance 'SESSION_NO_MIGRATION_UNSUPPORTED' }
  $runId = [Guid]::NewGuid().ToString('N').Substring(0, 12)
  $state = $null
  $integrityDiagnostic = @{}
  try {
    if ($NoMigration) {
      if (@($ExpectedMigrations).Count -gt 0) { Stop-Maintenance 'NO_MIGRATION_WITH_EXPECTED_SET' }
      $expected = @()
    } else { $expected = @(Get-Expected $ExpectedMigrations) }
    $commit = Get-GitCheckpoint $Repo $ApprovedCommit ([bool]$Synthetic)
    $uri = Get-PreflightSourceUri $config ([bool]$Synthetic)
    $preOwned = $null
    if ($Synthetic -and $config.PSObject.Properties['disposableRehearsal']) { $preOwned = Get-OwnedRehearsalTarget $config $uri $ConfigPath }
    $state = Get-CheckedState $config $uri $Repo $commit $expected
    $ownedBinding = ''
    if ($Synthetic -and $config.PSObject.Properties['disposableRehearsal']) {
      $ownedBinding = (Get-OwnedRehearsalTarget $config $uri $ConfigPath).Binding
      if (-not $NoMigration -and -not (Test-ExactOutboxPending $state)) { Stop-Maintenance 'OWNED_REHEARSAL_EXACT_TRANSITION_REQUIRED' }
      if ($NoMigration -and $config.splitRolePolicyProfile.stage -cne 'split-outbox') { Stop-Maintenance 'OWNED_REHEARSAL_POST_PROFILE_REQUIRED' }
    }
    if ($NoMigration) {
      [void](Save-SafeReport $config ([ordered]@{
        version = 1; runId = $runId; checkedUtc = [DateTime]::UtcNow.ToString('o')
        approvedCommit = $commit; plannedPending = @(); lastObservedPending = @()
        lastObservedAppliedCount = $state.ledger.AppliedCount
        lastObservedFailedCount = $state.ledger.FailedCount
        observationUtc = [DateTime]::UtcNow.ToString('o')
        preflight = 'SKIPPED_NO_MIGRATION'; backup = 'NOT_NEEDED'; restore = 'NOT_NEEDED'
        simulation = 'NOT_NEEDED'; structure = 'NOT_NEEDED'
        sequencePermissions = 'NOT_NEEDED'; oldAppCompatibility = 'NOT_NEEDED'
        apply = 'NOT_ATTEMPTED'; result = 'SKIPPED_NO_MIGRATION'; reasonCode = ''
        approvalReference = ''; nextAction = 'NO_SCHEMA_ACTION'
      }))
      Write-Output "PREFLIGHT SKIPPED_NO_MIGRATION; run=$runId; observedPending=0"
      return
    }
    $snapshotHolder = $null
    $snapshotError = $null
    $snapshotCleanupError = $null
    try {
      $snapshotHolder = Start-ExportedSnapshot $config $uri
      if ($sessionMode) { Start-SessionSnapshotProof $config $uri $snapshotHolder $state.snapshot }
      $before = Get-RepresentativeFingerprints $config $uri @{} $snapshotHolder.Id
      $beforeStructure = Get-StructureFingerprint $config $uri $snapshotHolder.Id
      if ($sessionMode) { Assert-SessionSnapshotProof $snapshotHolder }
      $backup = New-PrivateBackup $config $uri $runId $snapshotHolder.Id
      if ($sessionMode) { Assert-SessionSnapshotProof $snapshotHolder }
    } catch { $snapshotError = $_ }
    finally {
      try { if ($sessionMode) { Stop-SessionSnapshotProof $snapshotHolder } }
      catch { $snapshotCleanupError = $_ }
      try { Stop-ExportedSnapshot $snapshotHolder }
      catch { if (-not $snapshotCleanupError) { $snapshotCleanupError = $_ } }
    }
    if ($snapshotError) {
      if ($snapshotCleanupError) {
        $snapshotError.Exception.Data['SessionCleanupCode'] = Get-SafeErrorCode $snapshotCleanupError
      }
      throw $snapshotError
    }
    if ($snapshotCleanupError) { throw $snapshotCleanupError }
    $cluster = $null
    $outboxBoundary = $null
    try {
      $cluster = New-DisposableCluster $config $runId
      Restore-DisposableBackup $config $cluster $backup
      $restored = Get-RepresentativeFingerprints $config $cluster.Uri
      Compare-RepresentativeFingerprints $before $restored -Stage 'RESTORE' `
        -Diagnostic $integrityDiagnostic
      $restoredStructure = Get-StructureFingerprint $config $cluster.Uri
      Assert-StructureEqual $beforeStructure $restoredStructure
      $restoreLedger = @(Get-ProductionLedger $config $cluster.Uri)
      [void](Compare-MigrationLedger $state.migrations $restoreLedger $expected)
      Invoke-DisposableMigration $config $cluster $Repo
      $afterLedger = @(Get-ProductionLedger $config $cluster.Uri)
      [void](Compare-MigrationLedger $state.migrations $afterLedger @())
      if (Test-ExactOutboxPending $state) {
        $outboxBoundary = Get-ExactOutboxMigrationBoundary $config $cluster.Uri $Repo $false
      }
      $excluded = @{}
      foreach ($migration in $state.audits) {
        foreach ($table in $migration.audit.AddedColumns.Keys) {
          if (-not $excluded.ContainsKey($table)) { $excluded[$table] = @() }
          $excluded[$table] += @($migration.audit.AddedColumns[$table])
        }
      }
      $after = Get-RepresentativeFingerprints $config $cluster.Uri $excluded
      Compare-RepresentativeFingerprints $restored $after $true 'POST_MIGRATION' `
        $integrityDiagnostic
      Assert-CreatedObjects $config $cluster.Uri $state.audits
      Assert-SequenceRolePermissions $config $uri $cluster $state.audits `
        $state.snapshot.role $state.applicationRole
    } finally { if ($cluster) { Stop-DisposableCluster $config $cluster } }
    $plan = [ordered]@{
      version = 1
      runId = $runId
      createdUtc = [DateTime]::UtcNow.ToString('o')
      approvedCommit = $commit
      connectionMode = Get-MaintenanceConnectionMode $config
      sessionTransport = if ($sessionMode) { Get-SessionTransportAttestation $config } else { $null }
      sessionSnapshotAndLockProof = if ($sessionMode) { 'PASS' } else { 'NOT_APPLICABLE' }
      targetFingerprint = $state.fingerprint
      applicationRole = $state.applicationRole
      appliedCount = $state.ledger.AppliedCount
      pending = @($expected)
      migrations = @($state.audits | ForEach-Object {
          [ordered]@{ name = $_.name; sha256 = $_.sha256; risk = $_.audit.Risk }
        })
      backup = [ordered]@{ path = $backup.Path; sha256 = $backup.Sha256;
        bytes = $backup.Bytes; tocEntries = $backup.TocEntries }
      restore = 'PASS'
      localMigration = 'PASS'
      dataIntegrity = 'PASS'
      structure = 'PASS'
      sequencePermissions = 'PASS'
      backupScope = 'public_schema_no_owner_no_acl'
      oldAppNewDb = 'PASS_SCHEMA_ONLY'
      synthetic = [bool]$Synthetic
      executionKind = if ($ownedBinding) { 'owned_disposable' } else { 'standard' }
      ownedTargetBinding = $ownedBinding
      outboxSchemaBoundary = $outboxBoundary
    }
    $planPath = Save-SealedPlan $config $plan
    [void](Write-Report $config $plan 'PREFLIGHT_ONLY' '' '' $state.ledger)
    Write-Output "PREFLIGHT PASS; run=$runId; pending=$($expected -join ','); restore=PASS; isolatedMigration=PASS; dataIntegrity=PASS; oldAppNewDb=PASS_SCHEMA_ONLY"
    Write-Output "SEALED PLAN: $planPath"
    Write-Output 'No production migration was applied.'
  } catch {
    $code = Get-SafeErrorCode $_
    try {
      [void](Save-SafeReport $config ([ordered]@{
        version = 1; runId = $runId; checkedUtc = [DateTime]::UtcNow.ToString('o')
        approvedCommit = $ApprovedCommit; plannedPending = @($ExpectedMigrations)
        lastObservedPending = if ($state) { @($state.ledger.Pending) } else { $null }
        lastObservedAppliedCount = if ($state) { $state.ledger.AppliedCount } else { $null }
        lastObservedFailedCount = if ($state) { $state.ledger.FailedCount } else { $null }
        observationUtc = if ($state) { [DateTime]::UtcNow.ToString('o') } else { $null }
        preflight = 'BLOCKED'; backup = 'UNKNOWN'; restore = 'UNKNOWN'
        simulation = 'UNKNOWN'; structure = 'UNKNOWN'; sequencePermissions = 'UNKNOWN'
        oldAppCompatibility = 'UNKNOWN'; apply = 'NOT_ATTEMPTED'
        result = 'PREFLIGHT_BLOCKED'; reasonCode = $code; approvalReference = ''
        sessionCleanupCode = if ($_.Exception.Data.Contains('SessionCleanupCode')) {
          [string]$_.Exception.Data['SessionCleanupCode']
        } else { '' }
        integrityMismatch = Get-SafeFingerprintMismatch $code $integrityDiagnostic
        nextAction = 'FIX_CAUSE_RERUN_PREFLIGHT'
      }))
    } catch { }
    throw
  }
}

function Assert-ApplyExecutionContext([string]$Repo,[object]$config,[object]$plan,[Uri]$uri,
    [ValidateSet('production','owned_disposable')][string]$Kind) {
  if ($Kind -ceq 'production') {
    if ($Mode -ne 'Apply' -or $Synthetic -or $config.targetKind -cne 'production' -or $plan.synthetic) {
      Stop-Maintenance 'PRODUCTION_EXECUTION_CONTEXT_REQUIRED'
    }
    Assert-DirectApplyConnection $config $plan
    [void](Get-PrivateDatabaseUri $config 'DIRECT_URL' $false)
  } else {
    if ($Mode -ne 'RehearseApply' -or -not $Synthetic -or $config.targetKind -cne 'synthetic' -or
        -not $plan.synthetic -or -not $plan.PSObject.Properties['executionKind'] -or $plan.executionKind -cne 'owned_disposable') {
      Stop-Maintenance 'OWNED_EXECUTION_CONTEXT_REQUIRED'
    }
    $owned=Get-OwnedRehearsalTarget $config $uri $ConfigPath
    if (-not $plan.PSObject.Properties['ownedTargetBinding'] -or $plan.ownedTargetBinding -cne $owned.Binding) {
      Stop-Maintenance 'OWNED_REHEARSAL_PLAN_TARGET_MISMATCH'
    }
    if (@($plan.pending).Count -ne 1 -or $plan.pending[0] -cne '20261215000100_document_cleanup_outbox') {
      Stop-Maintenance 'OWNED_REHEARSAL_EXACT_TRANSITION_REQUIRED'
    }
  }
  if (@($plan.pending).Count -eq 1 -and $plan.pending[0] -ceq '20261215000100_document_cleanup_outbox') {
    Assert-ExactOutboxTransitionSource $Repo|Out-Null
    Assert-OutboxCreationDefaults $config $uri|Out-Null
    if (-not $plan.PSObject.Properties['outboxSchemaBoundary']) { Stop-Maintenance 'OUTBOX_SEALED_BOUNDARY_REQUIRED' }
    $b=$plan.outboxSchemaBoundary
    if (-not $b -or $b.version -ne 1 -or $b.kind -cne 'exact66_empty_unprovisioned' -or
        $b.servingReady -isnot [bool] -or $b.servingReady -or
        $b.migrationSha256 -cne '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138' -or
        $b.structure.digest -cnotmatch '^[0-9a-f]{64}$' -or $b.structure.count -le 0) {
      Stop-Maintenance 'OUTBOX_SEALED_BOUNDARY_REQUIRED'
    }
  }
}

function Invoke-Apply([string]$Repo) {
  if ($Synthetic) { Stop-Maintenance 'SYNTHETIC_APPLY_FORBIDDEN' }
  if (-not $ApprovalReference -or $ApprovalReference -notmatch '^[A-Za-z0-9:/._#-]{8,200}$') { Stop-Maintenance 'SEPARATE_APPROVAL_REFERENCE_REQUIRED' }
  $config=Get-Config $Repo
  $actualPlanPath=if($PlanPath){$PlanPath}else{Get-LatestPlanPath $config}
  $plan=Read-SealedPlan $config $actualPlanPath
  Assert-DirectApplyConnection $config $plan
  if ($plan.synthetic) { Stop-Maintenance 'SYNTHETIC_PLAN_APPLY_FORBIDDEN' }
  Invoke-ApprovedApplyLifecycle $Repo $config $plan 'production'
}

function Invoke-OwnedRehearsalApply([string]$Repo) {
  if (-not $Synthetic) { Stop-Maintenance 'OWNED_REHEARSAL_SYNTHETIC_REQUIRED' }
  $config=Get-Config $Repo
  $actualPlanPath=if($PlanPath){$PlanPath}else{Get-LatestPlanPath $config}
  $plan=Read-SealedPlan $config $actualPlanPath
  Invoke-ApprovedApplyLifecycle $Repo $config $plan 'owned_disposable'
}

function Invoke-ApprovedApplyLifecycle([string]$Repo,[object]$config,[object]$plan,
    [ValidateSet('production','owned_disposable')][string]$Kind) {
  if (-not $ApprovalReference -or $ApprovalReference -notmatch '^[A-Za-z0-9:/._#-]{8,200}$') {
    Stop-Maintenance 'SEPARATE_APPROVAL_REFERENCE_REQUIRED'
  }
  if ($plan.restore -ne 'PASS' -or $plan.localMigration -ne 'PASS' -or
      $plan.dataIntegrity -ne 'PASS' -or $plan.structure -ne 'PASS' -or
      $plan.sequencePermissions -ne 'PASS' -or
      $plan.oldAppNewDb -ne 'PASS_SCHEMA_ONLY' -or
      @($plan.pending).Count -eq 0 -or
      @($plan.pending).Count -ne @($plan.migrations).Count) {
    Stop-Maintenance 'SEALED_PLAN_INCOMPLETE'
  }
  if ($ApprovedCommit -and $ApprovedCommit -ne $plan.approvedCommit) {
    Stop-Maintenance 'APPROVED_COMMIT_MISMATCH'
  }
  Assert-PlanFresh $plan
  Assert-PlanNotAttempted $config $plan | Out-Null
  Assert-BackupSealed $config $plan
  $uri = Get-PrivateDatabaseUri $config 'DIRECT_URL' ($Kind -ceq 'owned_disposable')
  Assert-ApplyExecutionContext $Repo $config $plan $uri $Kind
  $state = Get-CheckedState $config $uri $Repo $plan.approvedCommit @($plan.pending)
  Assert-StateEqualsPlan $state $plan
  Assert-FinalSequencePermissions $config $uri $state
  $phrase = Get-ApprovalPhrase $config $plan
  Write-Output 'Operator attestation reference recorded (not independently authenticated). Type:'
  Write-Output $phrase
  $typed = Read-Host 'Confirmation'
  if (-not (Test-ApprovalPhrase $config $plan $typed)) {
    Stop-Maintenance 'INTERACTIVE_CONFIRMATION_FAILED'
  }
  # The lock covers the final recheck, attempted marker, guarded command, and report.
  $targetLock = Enter-TargetLock $config $uri
  $databaseLock = $null
  try {
    $databaseLock = Start-DatabaseApplyLock $config $uri
    Assert-PlanFresh $plan
    Assert-BackupSealed $config $plan
    $state = Get-CheckedState $config $uri $Repo $plan.approvedCommit @($plan.pending)
    Assert-StateEqualsPlan $state $plan
    Assert-FinalSequencePermissions $config $uri $state
    if ($databaseLock.Process.HasExited) { Stop-Maintenance 'TARGET_DATABASE_LOCK_LOST' }
    Assert-PlanNotAttempted $config $plan | Out-Null
    Assert-ApplyExecutionContext $Repo $config $plan $uri $Kind
    Mark-PlanAttempted $config $plan
    [void](Write-Report $config $plan 'ATTEMPTED_UNVERIFIED' `
      'AWAITING_GUARDED_COMMAND' $ApprovalReference)
    $boundedUri = Get-PinnedPrismaUri $config $uri $true
    if ($Kind -ceq 'owned_disposable') {
      $owned=Get-OwnedRehearsalTarget $config $uri $ConfigPath
      try {
        Invoke-DisposableMigration $config $owned $Repo
        $execution=[pscustomobject]@{ExitCode=0;Diagnostic=(Read-GuardedMigrationDiagnostic @() 0)}
      } catch {
        [void](Write-Report $config $plan 'APPLY_ERROR' 'OWNED_COMMAND_FAILED_NO_RETRY' $ApprovalReference)
        Stop-Maintenance 'OWNED_COMMAND_FAILED_NO_RETRY'
      }
    } else {
    $execution = Invoke-WithIsolatedEnvironment $config $null @{
      DB_MIGRATE_TARGET = 'production'
      DB_MIGRATE_CONFIRM = 'production'
      DB_MIGRATE_EXPECTED_HOST = $config.expectedHost
      DIRECT_URL = $boundedUri.AbsoluteUri
      DATABASE_URL = $boundedUri.AbsoluteUri
    } {
      $oldPreference = $ErrorActionPreference
      Push-Location $Repo
      try {
        $ErrorActionPreference = 'Continue'
        # This is the sole authorized production migration command; child output is never echoed.
        $output = @(& (Join-Path $config.nodeBin 'npm.cmd') run db:migrate:deploy 2>$null)
        $nativeExit = $LASTEXITCODE
        return [pscustomobject]@{ ExitCode = $nativeExit;
          Diagnostic = (Read-GuardedMigrationDiagnostic $output $nativeExit) }
      } finally {
        $ErrorActionPreference = $oldPreference
        Pop-Location
      }
    }
    }
    if ($execution.ExitCode -ne 0) {
      [Console]::Error.WriteLine('MIGRATION DIAGNOSTIC: ' + ($execution.Diagnostic | ConvertTo-Json -Compress))
      [void](Write-Report $config $plan 'APPLY_ERROR' 'GUARDED_COMMAND_FAILED' $ApprovalReference -CommandDiagnostic $execution.Diagnostic)
      Stop-Maintenance 'GUARDED_COMMAND_FAILED_DO_NOT_RETRY'
    }
    if ($databaseLock.Process.HasExited) { Stop-Maintenance 'TARGET_DATABASE_LOCK_LOST_AFTER_APPLY' }
    try {
      $ledger = @(Get-ProductionLedger $config $uri)
      $observed = Compare-MigrationLedger (Get-MigrationFiles $Repo) $ledger @()
      if (@($plan.pending).Count -eq 1 -and $plan.pending[0] -ceq '20261215000100_document_cleanup_outbox') {
        $boundary=Get-ExactOutboxMigrationBoundary $config $uri $Repo $true
        Assert-StructureEqual $plan.outboxSchemaBoundary.structure $boundary.structure
        [void](Write-Report $config $plan 'APPLIED_SCHEMA_BOUNDARY' '' $ApprovalReference $observed $execution.Diagnostic)
        Write-Output ("APPLIED_SCHEMA_BOUNDARY; run="+$plan.runId+"; pending=0; servingReady=false; next=SEPARATE_TRANSACTIONAL_POLICY_WINDOW")
        return
      }
      [void](Write-Report $config $plan 'APPLIED' '' $ApprovalReference $observed $execution.Diagnostic)
      Write-Output "APPLIED; run=$($plan.runId); pending=0; failed=0"
    } catch {
      $postCode=if(@($plan.pending).Count -eq 1 -and $plan.pending[0] -ceq '20261215000100_document_cleanup_outbox'){'OUTBOX_POSTCHECK_FAILED'}else{'LEDGER_NOT_VERIFIED'}
      [void](Write-Report $config $plan 'POSTCHECK_FAILED' $postCode $ApprovalReference)
      Stop-Maintenance 'POSTCHECK_FAILED_DIAGNOSE_NO_RETRY'
    }
  } finally {
    Stop-DatabaseApplyLock $databaseLock
    $targetLock.Dispose()
  }
}

function Invoke-Status([string]$Repo, [bool]$Detailed) {
  $config = Get-Config $Repo
  $reportDir = Join-Path $config.privateDirectory 'reports'
  $plan = $null
  if ($PlanPath) {
    $plan = Read-SealedPlan $config $PlanPath
    $reportPath = Join-Path $reportDir ($plan.runId + '.json')
  } else {
    $latest = if (Test-Path -LiteralPath $reportDir -PathType Container) {
      Get-ChildItem -LiteralPath $reportDir -Filter '*.json' -File |
        Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
    } else { $null }
    $reportPath = if ($latest) { $latest.FullName } else { $null }
  }
  $attempted = if ($plan) {
    Test-Path -LiteralPath (Join-Path (Get-PlanDirectory $config) ($plan.runId + '.attempted'))
  } else { $false }
  if (-not $reportPath -or -not (Test-Path -LiteralPath $reportPath -PathType Leaf)) {
    if ($attempted) {
      Write-Output "STATUS ATTEMPTED_UNVERIFIED; run=$($plan.runId); commit=$($plan.approvedCommit)"
      Write-Output 'Apply=ATTEMPTED_UNVERIFIED; Outcome=UNKNOWN; currentDatabaseState=UNKNOWN'
      Write-Output 'Next: DIAGNOSE_LEDGER_AND_OUTCOME_NO_RETRY'
      return
    }
    Write-Output 'STATUS NO_HISTORY; lastObservedPending=UNKNOWN; currentDatabaseState=UNKNOWN'
    Write-Output 'Next: run PREFLIGHT with an approved commit and migration set.'
    return
  }
  Assert-PrivateAcl $reportPath
  $report = Get-Content -LiteralPath $reportPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if (-not $plan) {
    $candidate = Join-Path (Get-PlanDirectory $config) ($report.runId + '.sealed.json')
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
      $plan = Read-SealedPlan $config $candidate
    }
  }
  if (-not $attempted -and $plan) {
    $attempted = Test-Path -LiteralPath (Join-Path (Get-PlanDirectory $config) ($plan.runId + '.attempted'))
  }
  $result = [string]$report.result
  $effectiveApply = [string]$report.apply
  $effectiveOutcome = if ($report.PSObject.Properties['outcome']) {
    [string]$report.outcome
  } else { 'UNKNOWN' }
  $effectiveNext = [string]$report.nextAction
  if ($attempted -and $result -in @('PREFLIGHT_ONLY', 'ATTEMPTED_UNVERIFIED')) {
    $result = 'ATTEMPTED_UNVERIFIED'
    $effectiveApply = 'ATTEMPTED_UNVERIFIED'
    $effectiveOutcome = 'UNKNOWN'
    $effectiveNext = 'DIAGNOSE_LEDGER_AND_OUTCOME_NO_RETRY'
  }
  if ($plan -and -not $attempted -and $result -eq 'PREFLIGHT_ONLY') {
    try { Assert-PlanFresh $plan }
    catch { $result = 'PREFLIGHT_EXPIRED' }
  }
  $planned = if (@($report.plannedPending).Count) { $report.plannedPending -join ',' } else { 'NONE' }
  $observed = if ($null -eq $report.lastObservedPending) { 'UNKNOWN' }
    elseif (@($report.lastObservedPending).Count) { $report.lastObservedPending -join ',' }
    else { 'NONE' }
  Write-Output "STATUS $result; run=$($report.runId); commit=$($report.approvedCommit)"
  Write-Output "Planned pending: $planned"
  Write-Output "Last observed pending: $observed; appliedCount=$($report.lastObservedAppliedCount); failedCount=$($report.lastObservedFailedCount); observedUtc=$($report.observationUtc)"
  Write-Output "Preflight=$($report.preflight); backup=$($report.backup); restore=$($report.restore); simulation=$($report.simulation); structure=$($report.structure); sequencePermissions=$($report.sequencePermissions); oldApp=$($report.oldAppCompatibility); Apply=$effectiveApply; Outcome=$effectiveOutcome"
  Write-Output "Last checked UTC: $($report.checkedUtc); reason=$($report.reasonCode)"
  Write-Output "Current database state: UNKNOWN (offline). Next: $effectiveNext"
  if ($Detailed) { Write-Output "Redacted report: $reportPath" }
}

try {
  $repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
  switch ($Mode) {
    'Preflight' { Invoke-Preflight $repo }
    'Apply' { Invoke-Apply $repo }
    'RehearseApply' { Invoke-OwnedRehearsalApply $repo }
    'Status' { Invoke-Status $repo $false }
    'Report' { Invoke-Status $repo $true }
  }
} catch {
  $message = $_.Exception.Message
  $code = if ($message -match 'LMR:([A-Z0-9_]+)') { $Matches[1] } else { 'UNEXPECTED_ERROR' }
  $lockEvidence = Get-LockSafetyFailureEvidence $_
  if ($null -ne $lockEvidence) {
    [Console]::Error.WriteLine('LOCK SAFETY: ' + ($lockEvidence | ConvertTo-Json -Compress))
  }
  [Console]::Error.WriteLine("LOCAL MAINTENANCE BLOCKED: $code")
  if ($Synthetic -and $code -eq 'UNEXPECTED_ERROR') {
    [Console]::Error.WriteLine("SYNTHETIC DIAGNOSTIC: $($_.Exception.GetType().Name) line=$($_.InvocationInfo.ScriptLineNumber)")
    [Console]::Error.WriteLine('SYNTHETIC STACK: ' + ($_.ScriptStackTrace -replace "`r?`n", ' | '))
  }
  exit 1
}
