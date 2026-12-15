# Closed optional profile. Default remains zero public policies. No grants, role
# creation, SQL execution or installed Runner configuration changes occur here.
function Assert-CleanupPolicyContract([object]$Proof, [object]$Profile = $null) {
  $code = 'STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'
  if (($Proof.policies -isnot [int] -and $Proof.policies -isnot [long]) -or $Proof.policies -lt 0) { Stop-Maintenance $code }
  $descriptors = @($Proof.descriptors | Where-Object kind -CEQ 'policy')
  if ($Proof.policies -eq 0) {
    if ($descriptors.Count -or ($Proof.PSObject.Properties['policyDefinitions'] -and @($Proof.policyDefinitions).Count)) { Stop-Maintenance $code }
    return
  }
  if (-not $Profile -or -not $Profile.PSObject.Properties['version'] -or ($Profile.version -isnot [int] -and $Profile.version -isnot [long]) -or $Profile.version -ne 1 -or
      -not $Profile.PSObject.Properties['runtimeRole'] -or -not $Profile.PSObject.Properties['workerRole']) { Stop-Maintenance $code }
  foreach ($name in @($Profile.runtimeRole,$Profile.workerRole)) {
    if ($name -isnot [string] -or $name -cnotmatch '^[a-z][a-z0-9_]{2,62}$' -or $name -cin @('public','postgres','anon','authenticated','service_role')) { Stop-Maintenance $code }
  }
  if ($Profile.runtimeRole -ceq $Profile.workerRole -or $Proof.policies -ne 3 -or $descriptors.Count -ne 3 -or
      -not $Proof.PSObject.Properties['policyDefinitions'] -or @($Proof.policyDefinitions).Count -ne 3) { Stop-Maintenance $code }
  $runtime = $Profile.runtimeRole; $worker = $Profile.workerRole
  $enqueue = @'
((CURRENT_USER = '__RUNTIME__'::name) AND ("organizationId" = current_setting('legalhub.cleanup_organization'::text, true)) AND (status = 'pending'::text) AND (attempts = 0) AND ("leaseUntil" IS NULL) AND ("leaseToken" IS NULL) AND ("lastError" IS NULL) AND (length("encryptedPayload") > 0))
'@
  $enqueue = $enqueue.Replace('__RUNTIME__',$runtime)
  $workerExpr = "(CURRENT_USER = '$worker'::name)"
  $expected = @{
    cleanup_runtime_enqueue=@('a',$null,$enqueue)
    cleanup_worker_select=@('r',$workerExpr,$null)
    cleanup_worker_update=@('w',$workerExpr,$workerExpr)
  }
  foreach ($name in $expected.Keys) {
    $rows = @($Proof.policyDefinitions | Where-Object name -CEQ $name)
    $desc = @($descriptors | Where-Object name -CEQ ('DocumentCleanupJob.'+$name))
    if ($rows.Count -ne 1 -or $desc.Count -ne 1) { Stop-Maintenance $code }
    $p = $rows[0]; $e = $expected[$name]
    foreach ($field in @('name','table','command','permissive','roles','using','check')) {
      if (-not $p.PSObject.Properties[$field]) { Stop-Maintenance $code }
    }
    if ($p.table -cne 'DocumentCleanupJob' -or $p.command -cne $e[0] -or
        $p.permissive -isnot [bool] -or -not $p.permissive -or $p.roles -cne '{0}' -or
        $p.using -cne $e[1] -or $p.check -cne $e[2]) { Stop-Maintenance $code }
    # Bind the actual accepted policy into the portable restore fingerprint.
    $d = $desc[0].definition | ConvertFrom-Json
    foreach ($field in @('name','table','command','permissive','roles','using','check')) {
      if (-not $d.PSObject.Properties[$field] -or $d.$field -cne $p.$field) { Stop-Maintenance $code }
    }
  }
  $flags = @($Proof.descriptors | Where-Object { $_.kind -ceq 'table_flags' -and $_.name -ceq 'DocumentCleanupJob' })
  if ($flags.Count -ne 1) { Stop-Maintenance $code }
  $f = $flags[0].definition | ConvertFrom-Json
  if ($f.persistence -cne 'p' -or $f.rls -isnot [bool] -or -not $f.rls -or
      $f.forceRls -isnot [bool] -or -not $f.forceRls -or $null -ne $f.options) { Stop-Maintenance $code }
}
