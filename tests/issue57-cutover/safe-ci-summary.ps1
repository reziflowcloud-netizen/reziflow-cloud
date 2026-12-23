param([Parameter(Mandatory=$true)][string]$ReceiptPath)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
function Field($Object,[string]$Name){if($null -ne $Object -and $Object.PSObject.Properties[$Name]){return $Object.$Name};return $null}
function Count($Object,[string]$Name){$v=Field $Object $Name;if($null -eq $v){return $null};if(($v -isnot [int] -and $v -isnot [long]) -or $v -lt 0 -or $v -gt 128){throw 'INVALID_COUNT'};return $v}
function Flag($Object,[string]$Name){$v=Field $Object $Name;if($null -eq $v){return $null};if($v -isnot [bool]){throw 'INVALID_FLAG'};return $v}
try{
 $path=[IO.Path]::GetFullPath($ReceiptPath)
 if(-not(Test-Path -LiteralPath $path -PathType Leaf)){Write-Output '{"event":"CUTOVER_CI_ALLOWLISTED_SUMMARY","status":"MISSING_RECEIPT"}';exit 1}
 $parent=$path
 while($parent){if([IO.File]::GetAttributes($parent) -band [IO.FileAttributes]::ReparsePoint){throw 'REPARSE_REFUSED'};$next=[IO.Path]::GetDirectoryName($parent);if($next -eq $parent){break};$parent=$next}
 if((Get-Item -LiteralPath $path).Length -gt 131072){throw 'SIZE_REFUSED'}
 $raw=[IO.File]::ReadAllText($path)|ConvertFrom-Json
 if((Field $raw 'event') -cne 'PENDING_OUTBOX_TRANSITION_LOCAL' -or (Field $raw 'status') -cnotin @('PASS','REFUSED')){throw 'INVALID_EVENT'}
 $version=[regex]::Match([string](Field $raw 'postgres'),'(?<!\d)(17|18)\.\d{1,2}(?!\d)').Value
 if($version -cnotin @('17.12','18.6','18.7')){$version='UNKNOWN'}
 $phases=@{
  'exact62 runs only on a clearly synthetic legacy-owner model before the switch'='LEGACY_MODEL'
  'atomic66 fileless pre-switch reads/writes/delete are compatible with exact62 schema on the synthetic old actor'='FILELESS_PRECOMPATIBILITY'
  'atomic66 file-bearing delete refuses on pre-outbox schema and preserves every tested child without provider effects'='PRE_SCHEMA_REFUSAL'
  'admission gate rejects62 before any handler is loaded with restricted credentials'='OLD_ARTIFACT_ADMISSION'
  'restricted runtime is activated only after real migration and fresh post-profile validation while62 stays stopped'='RESTRICTED_ACTIVATION'
  'actual66 scoped CRM reads/writes/delete and foreign tenant refusal work on resulting post-schema rights'='SCOPED_CRM'
  'independently retained66 artifact replaces candidate without restoring old grants or attaching62'='RETAINED_ARTIFACT'
  'paused supervisor and actual disabled CLI leave committed encrypted jobs untouched'='PAUSED_CLI'
  'pause closes new admission and waits for actual in-flight bounded worker before declaring drained'='INFLIGHT_DRAIN'
  'wrong or missing recovered key cannot deliver and retains retryable ciphertext'='KEY_REFUSAL'
  'paused public database backup/restore and separate key recovery survive worker loss with fresh target/profile proof'='QUEUE_RECOVERY'
 }
 $cutover=@();$entries=Field $raw 'cutover';if($null -ne $entries -and @($entries).Count -gt 2){throw 'TOO_MANY_STAGES'}
 foreach($r in @($entries)){
  if($null -eq $r){continue}
  $stage=Field $r 'stage';$status=Field $r 'status'
  if($stage -cnotin @('before','after') -or $status -cnotin @('PASS','REFUSED')){throw 'INVALID_STAGE'}
  $phase='UNKNOWN';$name=Field $r 'currentCheck';if($null -ne $name -and $phases.ContainsKey([string]$name)){$phase=$phases[[string]$name]}elseif($status -ceq 'PASS'){$phase='COMPLETE'}
  $safe=[ordered]@{stage=$stage;status=$status;passed=(Count $r 'passed');failedAfterChecks=(Count $r 'failedAfterChecks');phase=$phase;supervisorPausedAtExit=(Flag $r 'supervisorPausedAtExit');remainingWorkerChildren=(Count $r 'remainingWorkerChildren');productionConnections=(Count $r 'productionConnections');providerCalls=(Count $r 'providerCalls');realSecretsRead=(Count $r 'realSecretsRead')}
  $recovery=Field $r 'recoveryPhase';$code=Field $r 'safeCode';$safe.recoveryPhase='NONE';$safe.safeCode='NONE'
  if($stage -ceq 'after' -and ($status -ceq 'PASS' -or $phase -ceq 'QUEUE_RECOVERY') -and $null -eq $recovery){throw 'MISSING_RECOVERY_PHASE'}
  if($null -ne $recovery){
   if($stage -cne 'after' -or $recovery -cnotin @('BACKUP','RESTORE','TARGET','ACL_REFUSAL','ACL_APPLY','PROFILE','PROFILE_CONFIG','PROFILE_TOOLS','PROFILE_IDENTITY','PROFILE_STRUCTURE','PROFILE_CAPS','PROFILE_RUNTIME','CRM','WORKER','SOURCE_QUEUE','COMPLETE')){throw 'INVALID_RECOVERY_PHASE'}
   if($status -ceq 'PASS' -and $recovery -cne 'COMPLETE'){throw 'INVALID_RECOVERY_COMPLETION'}
   if($recovery -ceq 'COMPLETE' -and (($status -ceq 'PASS' -and (Count $r 'passed') -ne 7) -or ($status -ceq 'REFUSED' -and (Count $r 'failedAfterChecks') -ne 7) -or $null -ne (Field $r 'currentCheck'))){throw 'INVALID_RECOVERY_COMPLETION'}
   if($recovery -cne 'COMPLETE' -and ((Count $r 'failedAfterChecks') -ne 6 -or $null -eq (Field $r 'currentCheck'))){throw 'INVALID_RECOVERY_PROGRESS'}
   $safe.recoveryPhase=$recovery
  }
  if($null -ne $code){if($code -cnotin @('ERR_ASSERTION','Error','AssertionError','TypeError','REFUSED','P1000','P1001','P1002','P1003','P1010','P1011','P2003','P2010','P2028','42501','42704','ENOENT','EACCES','EPERM')){throw 'INVALID_SAFE_CODE'};$safe.safeCode=$code}
  $failure=Field $r 'workerFailure'
  if($null -ne $failure){
   if(@($failure.PSObject.Properties.Name).Count -ne 2 -or @($failure.PSObject.Properties.Name|Where-Object {$_ -cnotin @('phase','errorClass')}).Count -ne 0){throw 'INVALID_FAILURE_KEYS'}
   $workerPhase=Field $failure 'phase';$errorClass=Field $failure 'errorClass'
   if($workerPhase -cnotin @('CONFIG','ARTIFACT','DEPENDENCIES','IDENTITY','WORKER_GUARD','KEY_RECOVERY','BATCH','RESULT','UNKNOWN') -or $errorClass -cnotin @('ASSERTION','PERMISSION','DATABASE','FILESYSTEM','REFUSED')){throw 'INVALID_FAILURE_ENUM'}
   $safe.workerFailure=[ordered]@{phase=$workerPhase;errorClass=$errorClass}
  }
  $cutover+=,[pscustomobject]$safe
 }
 $summary=[ordered]@{event='CUTOVER_CI_ALLOWLISTED_SUMMARY';status=(Field $raw 'status');postgres=$version;mainPassed=(Count $raw 'passed');ownedClusterStopped=(Flag $raw 'ownedClusterStopped');productionConnections=(Count $raw 'productionConnections');installedRunnerChanged=(Flag $raw 'installedRunnerChanged');cutover=$cutover}
 Write-Output ($summary|ConvertTo-Json -Depth 6 -Compress)
}catch{Write-Output '{"event":"CUTOVER_CI_ALLOWLISTED_SUMMARY","status":"INVALID_RECEIPT"}';exit 1}
