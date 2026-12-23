# Test-only persisted configuration path. No installed configuration is read.
function Read-SyntheticJsonProfileConfig([object]$Config,[string]$Property,[string]$ProfileJson) {
  if($Config.targetKind -cne 'synthetic' -or $Config.expectedHost -cne '127.0.0.1' -or
      $Config.expectedApplicationHost -cne '127.0.0.1' -or
      $Property -cnotin @('splitRolePolicyProfile','analyticsReaderPolicyProfile')){throw 'JSON_PROFILE_FIXTURE_TARGET_REQUIRED'}
  [void](Assert-ChildPath $Config.privateDirectory (Join-Path $Config.privateDirectory 'config-json-fixture.json'))
  Assert-PrivateAcl $Config.privateDirectory
  if(-not(Test-Path -LiteralPath $Config.environmentFile)){
    [IO.File]::WriteAllText($Config.environmentFile,'',[Text.UTF8Encoding]::new($false))
    Set-PrivateAcl $Config.environmentFile
  }
  if((Get-Item -LiteralPath $Config.environmentFile).Length -ne 0){throw 'JSON_PROFILE_FIXTURE_ENV_MUST_BE_EMPTY'}
  $copy=$Config.PSObject.Copy()
  $marker='__SYNTHETIC_PROFILE_'+[Guid]::NewGuid().ToString('N')+'__'
  if($copy.PSObject.Properties[$Property]){$copy.$Property=$marker}
  else{$copy|Add-Member -NotePropertyName $Property -NotePropertyValue $marker}
  # Inject the exact raw JSON scalar types; do not normalize 2.0 into integer 2.
  $json=(ConvertTo-Json -InputObject $copy -Depth 12).Replace(('"'+$marker+'"'),$ProfileJson)
  $path=Join-Path $Config.privateDirectory ('config-'+[Guid]::NewGuid().ToString('N')+'.json')
  [IO.File]::WriteAllText($path,$json,[Text.UTF8Encoding]::new($false));Set-PrivateAcl $path
  try{return Read-MaintenanceConfig $path $true}
  finally{[IO.File]::Delete($path)}
}
