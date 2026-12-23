#requires -Version 7
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'cutover-safe-receipt.ps1')
$passed=0
function Check([bool]$Value){if(-not $Value){throw 'SAFE_RECEIPT_TEST_FAILED'};$script:passed++}
function Clone([object]$Value){return $Value|ConvertTo-Json -Depth 10|ConvertFrom-Json}
function Refuse([object]$Value,[string]$Stage='before'){
  try{[void](ConvertTo-CutoverSafeReceipt $Value $Stage)}catch{if($_.Exception.Message -cne 'CUTOVER_RECEIPT_INVALID'){throw};Check (-not $_.Exception.Message.Contains('NEVER_PUBLISH'));return}
  throw 'SAFE_RECEIPT_EXPECTED_REFUSAL'
}
$names=@('exact62 runs only on a clearly synthetic legacy-owner model before the switch','atomic66 fileless pre-switch reads/writes/delete are compatible with exact62 schema on the synthetic old actor','atomic66 file-bearing delete refuses on pre-outbox schema and preserves every tested child without provider effects','admission gate rejects62 before any handler is loaded with restricted credentials')
$valid=[pscustomobject]@{event='ISSUE57_STAGED_CUTOVER_RESULTS';version=1;stage='before';status='PASS';source62='672f3cb2301c27ab1a4963cf912dd6378a14a4a0';atomicSource='62a6e7b218799b1822ca856bbd44232e0f167a8a';checks=@($names|ForEach-Object {[pscustomobject]@{name=$_;status='PASS'}});passed=4;remainingWorkerChildren=0;supervisorPausedAtExit=$true;productionConnections=0;providerCalls=0;realSecretsRead=0;productionActor='UNKNOWN';productionRoleSelected=$false;actualProviderReadiness=$false;authContextStubbed=$true;actualHandlers=$true;actualWorkerService=$true}
$r=ConvertTo-CutoverSafeReceipt (Clone $valid) 'before';Check ($r.Summary.status -ceq 'PASS' -and $r.Summary.phase -ceq 'COMPLETE' -and $r.Summary.passed -eq 4)
$bad=Clone $valid;$bad|Add-Member -NotePropertyName token -NotePropertyValue 'NEVER_PUBLISH';Refuse $bad
$bad=Clone $valid;$bad.productionActor='NEVER_PUBLISH';Refuse $bad
$bad=Clone $valid;$bad.version='1';Refuse $bad
$bad=Clone $valid;$bad.passed=3;Refuse $bad
$bad=Clone $valid;$bad.checks[0].name='NEVER_PUBLISH';Refuse $bad
$bad=Clone $valid;$bad.remainingWorkerChildren=1;Refuse $bad
$bad=Clone $valid;$bad.supervisorPausedAtExit='true';Refuse $bad
$bad=Clone $valid;$bad.providerCalls=1;Refuse $bad
$bad=Clone $valid;$bad.status='REFUSED';$bad.checks=@();$bad.PSObject.Properties.Remove('passed');$bad|Add-Member -NotePropertyName failedAfterChecks -NotePropertyValue 0;$bad|Add-Member -NotePropertyName currentCheck -NotePropertyValue $names[0]
$r=ConvertTo-CutoverSafeReceipt $bad 'before';Check ($r.Summary.status -ceq 'REFUSED' -and $r.Summary.phase -ceq 'LEGACY_BEFORE')
$bad|Add-Member -NotePropertyName workerFailure -NotePropertyValue ([pscustomobject]@{phase='WORKER_GUARD';errorClass='PERMISSION'})
$r=ConvertTo-CutoverSafeReceipt $bad 'before';Check ($r.Summary.workerPhase -ceq 'WORKER_GUARD' -and $r.Summary.workerErrorClass -ceq 'PERMISSION')
$bad.workerFailure.phase='NEVER_PUBLISH';Refuse $bad
$bad=Clone $valid;$bad.checks[0]|Add-Member -NotePropertyName privatePath -NotePropertyValue 'NEVER_PUBLISH';Refuse $bad
$after=Clone $valid;$after.stage='after';$after.status='REFUSED';$after.checks=@();$after.PSObject.Properties.Remove('passed');$after|Add-Member -NotePropertyName failedAfterChecks -NotePropertyValue 0
$after|Add-Member -NotePropertyName disabledCli -NotePropertyValue ([pscustomobject]@{exitStatus=1;guardRefusal=$true;emptyStdout=$true;sourcePinned=$true})
$r=ConvertTo-CutoverSafeReceipt $after 'after';Check ($r.Summary.disabledCliExitStatus -eq 1 -and $r.Summary.disabledCliGuard -and $r.Summary.disabledCliEmptyStdout -and $r.Summary.disabledCliSourcePinned)
$after.disabledCli.exitStatus=$null;$r=ConvertTo-CutoverSafeReceipt $after 'after';Check ($null -eq $r.Summary.disabledCliExitStatus)
$after.disabledCli.exitStatus=256;Refuse $after 'after'
$after.disabledCli.exitStatus=1;$after.disabledCli.guardRefusal='true';Refuse $after 'after'
$after.disabledCli.guardRefusal=$true;$after.disabledCli|Add-Member -NotePropertyName rawError -NotePropertyValue 'NEVER_PUBLISH';Refuse $after 'after'
$all=Clone $valid;$all.stage='after';$all.passed=7
$all.checks=@('restricted runtime is activated only after real migration and fresh post-profile validation while62 stays stopped','actual66 scoped CRM reads/writes/delete and foreign tenant refusal work on resulting post-schema rights','independently retained66 artifact replaces candidate without restoring old grants or attaching62','paused supervisor and actual disabled CLI leave committed encrypted jobs untouched','pause closes new admission and waits for actual in-flight bounded worker before declaring drained','wrong or missing recovered key cannot deliver and retains retryable ciphertext','paused public database backup/restore and separate key recovery survive worker loss with fresh target/profile proof'|ForEach-Object {[pscustomobject]@{name=$_;status='PASS'}})
$shape=@{disabledCli=[pscustomobject]@{exitStatus=1;guardRefusal=$true;emptyStdout=$true;sourcePinned=$true};independentRollbackArtifact=$true;source62RestrictedConnections=0;workerDelivery='at-least-once; local provider stub, no exactly-once claim';recoveryPhysicalTargetDifferent=$true;originalQueueNotReplayedOrMutatedByRecovery=$true;queueRecovery='actual PostgreSQL public no-owner/no-ACL backup and restore, separate transactional ACL fixture and fresh post-profile/target proof';oldPlanReusedForRecovery=$false;keyRecovery='new artificial DPAPI CurrentUser key backup read in fresh child';productionCrossMachineKeyRecovery='NOT_TESTED';recoveryPhase='COMPLETE'}
foreach($p in $shape.Keys){$all|Add-Member -NotePropertyName $p -NotePropertyValue $shape[$p]}
$r=ConvertTo-CutoverSafeReceipt (Clone $all) 'after';Check ($r.Summary.status -ceq 'PASS' -and $r.Summary.phase -ceq 'COMPLETE' -and $r.Summary.passed -eq 7)
$bad=Clone $all;$bad.disabledCli.guardRefusal=$false;Refuse $bad 'after'
$bad=Clone $all;$bad.PSObject.Properties.Remove('disabledCli');Refuse $bad 'after'
$bad=Clone $all;$bad|Add-Member -NotePropertyName workerFailure -NotePropertyValue ([pscustomobject]@{phase='BATCH';errorClass='REFUSED'});Refuse $bad 'after'
$r=ConvertTo-CutoverSafeReceipt (Clone $all) 'after';Check ($r.Summary.recoveryPhase -ceq 'COMPLETE' -and $r.Summary.safeCode -ceq 'NONE')
$bad=Clone $all;$bad.recoveryPhase='PROFILE';Refuse $bad 'after'
$bad=Clone $all;$bad.recoveryPhase='NEVER_PUBLISH';Refuse $bad 'after'
$bad=Clone $valid;$bad|Add-Member -NotePropertyName recoveryPhase -NotePropertyValue 'COMPLETE';Refuse $bad
$trace=Clone $all;$trace.status='REFUSED';$trace.checks=@($trace.checks|Select-Object -First 6);$trace.PSObject.Properties.Remove('passed');$trace|Add-Member -NotePropertyName failedAfterChecks -NotePropertyValue 6;$trace|Add-Member -NotePropertyName currentCheck -NotePropertyValue $all.checks[6].name;$trace|Add-Member -NotePropertyName safeCode -NotePropertyValue 'ERR_ASSERTION';$trace.recoveryPhase='PROFILE'
$r=ConvertTo-CutoverSafeReceipt (Clone $trace) 'after';Check ($r.Summary.recoveryPhase -ceq 'PROFILE' -and $r.Summary.safeCode -ceq 'ERR_ASSERTION')
$bad=Clone $trace;$bad.recoveryPhase='COMPLETE';Refuse $bad 'after'
$bad=Clone $trace;$bad.safeCode='NEVER_PUBLISH';Refuse $bad 'after'
$bad=Clone $trace;$bad.PSObject.Properties.Remove('recoveryPhase');Refuse $bad 'after'
$bad=Clone $all;$bad.PSObject.Properties.Remove('recoveryPhase');Refuse $bad 'after'
foreach($subphase in @('PROFILE_CONFIG','PROFILE_TOOLS','PROFILE_IDENTITY','PROFILE_STRUCTURE','PROFILE_CAPS','PROFILE_RUNTIME')){$bad=Clone $trace;$bad.recoveryPhase=$subphase;$r=ConvertTo-CutoverSafeReceipt $bad 'after';Check ($r.Summary.recoveryPhase -ceq $subphase)}
$late=Clone $all;$late.status='REFUSED';$late.PSObject.Properties.Remove('passed');$late|Add-Member -NotePropertyName failedAfterChecks -NotePropertyValue 7;$late|Add-Member -NotePropertyName safeCode -NotePropertyValue 'Error'
$r=ConvertTo-CutoverSafeReceipt $late 'after';Check ($r.Summary.recoveryPhase -ceq 'COMPLETE' -and $r.Summary.safeCode -ceq 'Error')
Write-Output ('CUTOVER_SAFE_RECEIPT_TESTS_PASS count='+$passed+' databaseConnections=0')
