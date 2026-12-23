# Test-only receipt validation. Never echo a callback stream or arbitrary value.
function ConvertTo-CutoverSafeReceipt([object]$Receipt,[ValidateSet('before','after')][string]$Stage) {
  try {
    $orders=@{
      before=@('exact62 runs only on a clearly synthetic legacy-owner model before the switch','atomic66 fileless pre-switch reads/writes/delete are compatible with exact62 schema on the synthetic old actor','atomic66 file-bearing delete refuses on pre-outbox schema and preserves every tested child without provider effects','admission gate rejects62 before any handler is loaded with restricted credentials')
      after=@('restricted runtime is activated only after real migration and fresh post-profile validation while62 stays stopped','actual66 scoped CRM reads/writes/delete and foreign tenant refusal work on resulting post-schema rights','independently retained66 artifact replaces candidate without restoring old grants or attaching62','paused supervisor and actual disabled CLI leave committed encrypted jobs untouched','pause closes new admission and waits for actual in-flight bounded worker before declaring drained','wrong or missing recovered key cannot deliver and retains retryable ciphertext','paused public database backup/restore and separate key recovery survive worker loss with fresh target/profile proof')
    }
    $phases=@{before=@('LEGACY_BEFORE','ATOMIC_BEFORE','PRE_SCHEMA_REFUSAL','LEGACY_ADMISSION');after=@('POST_PROFILE','CRM_SCOPE','RETAINED_ARTIFACT','PAUSED_CLI','INFLIGHT_DRAIN','KEY_REFUSAL','QUEUE_RECOVERY')}
    $allowed=@('event','version','stage','status','source62','atomicSource','checks','authContextStubbed','actualHandlers','actualWorkerService','productionConnections','providerCalls','realSecretsRead','productionActor','productionRoleSelected','actualProviderReadiness','simulatedLegacyActorOnly','productionPreSwitchCompatibility','independentArtifactFiles','passed','failedAfterChecks','currentCheck','safeCode','assertionActual','assertionExpected','remainingWorkerChildren','supervisorPausedAtExit','workerFailure','disabledCli','independentRollbackArtifact','source62RestrictedConnections','workerDelivery','recoveryPhysicalTargetDifferent','originalQueueNotReplayedOrMutatedByRecovery','queueRecovery','oldPlanReusedForRecovery','keyRecovery','productionCrossMachineKeyRecovery','recoveryPhase')
    if(-not $Receipt -or @($Receipt.PSObject.Properties|Where-Object Name -CNotIn $allowed).Count){throw 'invalid'}
    foreach($p in @('event','version','stage','status','source62','atomicSource','checks','remainingWorkerChildren','supervisorPausedAtExit','productionConnections','providerCalls','realSecretsRead','productionActor','productionRoleSelected','actualProviderReadiness','authContextStubbed','actualHandlers','actualWorkerService')){if(-not $Receipt.PSObject.Properties[$p]){throw 'invalid'}}
    if($Receipt.event -cne 'ISSUE57_STAGED_CUTOVER_RESULTS' -or ($Receipt.version -isnot [int] -and $Receipt.version -isnot [long]) -or $Receipt.version -ne 1 -or $Receipt.stage -cne $Stage -or $Receipt.status -cnotin @('PASS','REFUSED') -or $Receipt.source62 -cne '672f3cb2301c27ab1a4963cf912dd6378a14a4a0' -or $Receipt.atomicSource -cne '62a6e7b218799b1822ca856bbd44232e0f167a8a'){throw 'invalid'}
    foreach($p in @('productionConnections','providerCalls','realSecretsRead','source62RestrictedConnections')){if($Receipt.PSObject.Properties[$p] -and (($Receipt.$p -isnot [int] -and $Receipt.$p -isnot [long]) -or $Receipt.$p -ne 0)){throw 'invalid'}}
    foreach($p in @('authContextStubbed','actualHandlers','actualWorkerService','supervisorPausedAtExit','simulatedLegacyActorOnly','independentRollbackArtifact','recoveryPhysicalTargetDifferent','originalQueueNotReplayedOrMutatedByRecovery')){if($Receipt.PSObject.Properties[$p] -and ($Receipt.$p -isnot [bool] -or -not $Receipt.$p)){throw 'invalid'}}
    foreach($p in @('productionRoleSelected','actualProviderReadiness','oldPlanReusedForRecovery')){if($Receipt.PSObject.Properties[$p] -and ($Receipt.$p -isnot [bool] -or $Receipt.$p)){throw 'invalid'}}
    $strings=@{productionActor='UNKNOWN';productionPreSwitchCompatibility='UNKNOWN';productionCrossMachineKeyRecovery='NOT_TESTED';workerDelivery='at-least-once; local provider stub, no exactly-once claim';queueRecovery='actual PostgreSQL public no-owner/no-ACL backup and restore, separate transactional ACL fixture and fresh post-profile/target proof';keyRecovery='new artificial DPAPI CurrentUser key backup read in fresh child'}
    foreach($p in $strings.Keys){if($Receipt.PSObject.Properties[$p] -and $Receipt.$p -cne $strings[$p]){throw 'invalid'}}
    foreach($p in @('remainingWorkerChildren','passed','failedAfterChecks','assertionActual','assertionExpected','independentArtifactFiles')){if($Receipt.PSObject.Properties[$p] -and (($Receipt.$p -isnot [int] -and $Receipt.$p -isnot [long]) -or $Receipt.$p -lt 0 -or $Receipt.$p -gt 1000000)){throw 'invalid'}}
    if($Receipt.remainingWorkerChildren -gt 8){throw 'invalid'}
    if($Receipt.PSObject.Properties['independentArtifactFiles'] -and $Receipt.independentArtifactFiles -ne 418){throw 'invalid'}
    $rows=@($Receipt.checks);$order=$orders[$Stage]
    if($rows.Count -gt $order.Count){throw 'invalid'}
    for($i=0;$i -lt $rows.Count;$i++){if(-not $rows[$i] -or @($rows[$i].PSObject.Properties).Count -ne 2 -or -not $rows[$i].PSObject.Properties['name'] -or -not $rows[$i].PSObject.Properties['status'] -or $rows[$i].name -cne $order[$i] -or $rows[$i].status -cne 'PASS'){throw 'invalid'}}
    $phase=if($Receipt.status -ceq 'PASS'){'COMPLETE'}else{'BETWEEN_CHECKS'}
    if($Receipt.status -ceq 'PASS'){
      if($rows.Count -ne $order.Count -or -not $Receipt.PSObject.Properties['passed'] -or $Receipt.passed -ne $rows.Count -or $Receipt.remainingWorkerChildren -ne 0 -or $Receipt.PSObject.Properties['currentCheck'] -or $Receipt.PSObject.Properties['workerFailure']){throw 'invalid'}
    }else{
      if(-not $Receipt.PSObject.Properties['failedAfterChecks'] -or $Receipt.failedAfterChecks -ne $rows.Count){throw 'invalid'}
      if($Receipt.PSObject.Properties['currentCheck']){if($rows.Count -ge $order.Count -or $Receipt.currentCheck -cne $order[$rows.Count]){throw 'invalid'};$phase=$phases[$Stage][$rows.Count]}
    }
    if($Receipt.PSObject.Properties['safeCode'] -and $Receipt.safeCode -cnotin @('ERR_ASSERTION','Error','AssertionError','TypeError','REFUSED','P1000','P1001','P1002','P1003','P1010','P1011','P2003','P2010','P2028','42501','42704','ENOENT','EACCES','EPERM')){throw 'invalid'}
    $recoveryPhase='NONE';$safeCode='NONE'
    if($Receipt.PSObject.Properties['safeCode']){$safeCode=$Receipt.safeCode}
    if($Stage -ceq 'after' -and ($Receipt.status -ceq 'PASS' -or ($rows.Count -eq 6 -and $Receipt.PSObject.Properties['currentCheck'])) -and -not $Receipt.PSObject.Properties['recoveryPhase']){throw 'invalid'}
    if($Receipt.PSObject.Properties['recoveryPhase']){
      $recoveryPhase=$Receipt.recoveryPhase
      if($Stage -cne 'after' -or $recoveryPhase -cnotin @('BACKUP','RESTORE','TARGET','ACL_REFUSAL','ACL_APPLY','PROFILE','PROFILE_CONFIG','PROFILE_TOOLS','PROFILE_IDENTITY','PROFILE_STRUCTURE','PROFILE_CAPS','PROFILE_RUNTIME','CRM','WORKER','SOURCE_QUEUE','COMPLETE')){throw 'invalid'}
      if($Receipt.status -ceq 'PASS' -and $recoveryPhase -cne 'COMPLETE'){throw 'invalid'}
      if($recoveryPhase -ceq 'COMPLETE' -and ($rows.Count -ne 7 -or $Receipt.PSObject.Properties['currentCheck'])){throw 'invalid'}
      if($recoveryPhase -cne 'COMPLETE' -and ($rows.Count -ne 6 -or -not $Receipt.PSObject.Properties['currentCheck'])){throw 'invalid'}
    }
    $cliPresent=[bool]$Receipt.PSObject.Properties['disabledCli'];$cliStatus=$null;$cliGuard=$false;$cliEmpty=$false;$cliPinned=$false
    if($cliPresent){
      $d=$Receipt.disabledCli
      if($Stage -cne 'after' -or -not $d -or @($d.PSObject.Properties).Count -ne 4){throw 'invalid'}
      foreach($p in @('exitStatus','guardRefusal','emptyStdout','sourcePinned')){if(-not $d.PSObject.Properties[$p]){throw 'invalid'}}
      if($null -ne $d.exitStatus -and (($d.exitStatus -isnot [int] -and $d.exitStatus -isnot [long]) -or $d.exitStatus -lt 0 -or $d.exitStatus -gt 255)){throw 'invalid'}
      foreach($p in @('guardRefusal','emptyStdout','sourcePinned')){if($d.$p -isnot [bool]){throw 'invalid'}}
      $cliStatus=$d.exitStatus;$cliGuard=$d.guardRefusal;$cliEmpty=$d.emptyStdout;$cliPinned=$d.sourcePinned
    }
    if($Stage -ceq 'after' -and ($Receipt.status -ceq 'PASS' -or $rows.Count -ge 4) -and (-not $cliPresent -or $cliStatus -ne 1 -or -not $cliGuard -or -not $cliEmpty -or -not $cliPinned)){throw 'invalid'}
    $workerPhase='NONE';$workerClass='NONE'
    if($Receipt.PSObject.Properties['workerFailure']){
      $w=$Receipt.workerFailure
      if(-not $w -or @($w.PSObject.Properties).Count -ne 2 -or -not $w.PSObject.Properties['phase'] -or -not $w.PSObject.Properties['errorClass'] -or $w.phase -cnotin @('CONFIG','ARTIFACT','DEPENDENCIES','IDENTITY','WORKER_GUARD','KEY_RECOVERY','BATCH','RESULT','UNKNOWN') -or $w.errorClass -cnotin @('ASSERTION','PERMISSION','DATABASE','FILESYSTEM','REFUSED')){throw 'invalid'}
      $workerPhase=$w.phase;$workerClass=$w.errorClass
    }
    return [pscustomobject]@{Receipt=$Receipt;Summary=[ordered]@{event='CUTOVER_SAFE_SUMMARY';stage=$Stage;status=$Receipt.status;phase=$phase;recoveryPhase=$recoveryPhase;safeCode=$safeCode;passed=$rows.Count;remainingWorkerChildren=$Receipt.remainingWorkerChildren;supervisorPaused=$Receipt.supervisorPausedAtExit;workerPhase=$workerPhase;workerErrorClass=$workerClass;disabledCliPresent=$cliPresent;disabledCliExitStatus=$cliStatus;disabledCliGuard=$cliGuard;disabledCliEmptyStdout=$cliEmpty;disabledCliSourcePinned=$cliPinned}}
  }catch{throw 'CUTOVER_RECEIPT_INVALID'}
}
