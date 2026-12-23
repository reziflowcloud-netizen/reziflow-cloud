# Read-only proof of a NEW owned recovery database; never invokes Runner Apply.
param([string]$Root,[string]$Nonce,[string]$ExpectedDataDirectory,[string]$ExpectedBinding,[string]$ExpectedPostgresBin)
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
$recoveryProofStage='CONFIG'
try{
. (Join-Path $PSScriptRoot '../../scripts/local-maintenance/core.ps1')
Assert-PrivateAcl $Root;Assert-NotReparsePoint $Root
if([IO.File]::ReadAllText((Join-Path $Root 'CUTOVER_OWNED.txt')) -cne $Nonce -or $Nonce -cnotmatch '^[a-f0-9]{32}$'){throw 'RECOVERY_OWNERSHIP_REFUSED'}
if($ExpectedBinding -cnotmatch '^[a-f0-9]{64}$'){throw 'RECOVERY_BINDING_REFUSED'}
$configPath=Assert-ChildPath $Root (Join-Path $Root 'recovery-config.json');Assert-NotReparsePoint $configPath
$raw=Get-Content -LiteralPath $configPath -Raw|ConvertFrom-Json
foreach($entry in @(@('environmentFile','recovery.env'),@('privateDirectory','recovery-private'),@('backupDirectory','recovery-backups'))){
 $expected=Assert-ChildPath $Root (Join-Path $Root $entry[1])
 if([IO.Path]::GetFullPath([string]$raw.($entry[0])) -ine $expected){throw 'RECOVERY_CONFIG_PATH_REFUSED'}
 Assert-NotReparsePoint $expected
}
$recoveryProofStage='TOOLS'
if([IO.Path]::GetFullPath($raw.postgresBin) -ine [IO.Path]::GetFullPath($ExpectedPostgresBin) -or
   [IO.Path]::GetFullPath($raw.nodeBin) -ine [IO.Path]::GetDirectoryName((Get-Command node.exe -ErrorAction Stop).Source)){throw 'RECOVERY_TOOL_PATH_REFUSED'}
$recoveryProofStage='CONFIG'
foreach($p in @('recovery.env','recovery-config.json','recovery-private','recovery-backups')){
 $path=Assert-ChildPath $Root (Join-Path $Root $p);Assert-NotReparsePoint $path;Set-PrivateAcl $path
}
$config=Read-MaintenanceConfig (Join-Path $Root 'recovery-config.json') $true
$owner=Get-PrivateDatabaseUri $config 'DIRECT_URL' $true
$runtime=Get-PrivateDatabaseUri $config 'DATABASE_URL' $true
$recoveryProofStage='IDENTITY'
$state=Get-DatabaseIdentityState $config $owner
$directory=Invoke-ReadOnlyQuery $config $owner 'SHOW data_directory' 'RECOVERY_DIRECTORY_REFUSED'
if([IO.Path]::GetFullPath($directory).TrimEnd('\','/') -ine [IO.Path]::GetFullPath($ExpectedDataDirectory).TrimEnd('\','/')){throw 'RECOVERY_DIRECTORY_REFUSED'}
$binding=Get-Sha256Text ($state.clusterIdentity+':'+$state.databaseOid)
if($binding -cne $ExpectedBinding){throw 'RECOVERY_BINDING_REFUSED'}
$recoveryProofStage='STRUCTURE'
[void](Get-StructureProof $config $owner)
$recoveryProofStage='CAPS'
$caps=Get-SplitRoleCapabilityDigest $config $owner
$recoveryProofStage='RUNTIME'
$app=Get-ApplicationRoleState $config $runtime $state
if($app.role -cne 'transition_runtime_qa' -or $app.splitRoleDigest -cne $caps){throw 'RECOVERY_CAPABILITY_REFUSED'}
Write-Output '{"event":"OWNED_RECOVERY_POST_PROFILE_PASS","freshTargetMatched":true,"structure":true,"capabilities":true,"actualApplicationRole":true,"oldPlanReused":false}'
}catch{
 if($recoveryProofStage -cnotin @('CONFIG','TOOLS','IDENTITY','STRUCTURE','CAPS','RUNTIME')){$recoveryProofStage='CONFIG'}
 [ordered]@{event='OWNED_RECOVERY_POST_PROFILE_REFUSED';phase=$recoveryProofStage}|ConvertTo-Json -Compress
 exit 1
}
