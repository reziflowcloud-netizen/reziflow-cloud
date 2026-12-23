# Test-only source fixture. No Runtime Repo override is added to the Runner.
# Its script-relative pinning executes normally inside a newly owned Git source.
function Get-FixtureGitBytes([string]$Repo,[string]$Ref,[string]$Path) {
  if($Ref -cnotmatch '^[0-9a-f]{40}$' -or $Path -cnotmatch '^[A-Za-z0-9_./-]+$'){throw 'FROZEN_FIXTURE_GIT_INPUT_INVALID'}
  $psi=[Diagnostics.ProcessStartInfo]::new()
  $psi.FileName=(Get-Command git.exe -ErrorAction Stop).Source
  $psi.WorkingDirectory=$Repo;$psi.UseShellExecute=$false;$psi.CreateNoWindow=$true
  $psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
  foreach($arg in @('cat-file','blob',($Ref+':'+$Path))){$psi.ArgumentList.Add($arg)}
  $process=[Diagnostics.Process]::Start($psi);$stream=[IO.MemoryStream]::new()
  try{
    $drain=$process.StandardError.ReadToEndAsync();$process.StandardOutput.BaseStream.CopyTo($stream)
    $process.WaitForExit();[void]$drain.GetAwaiter().GetResult()
    if($process.ExitCode -ne 0){throw 'FROZEN_FIXTURE_GIT_BLOB_MISSING'}
    return ,$stream.ToArray()
  }finally{$stream.Dispose();$process.Dispose()}
}

function Copy-OwnedFixtureTree([string]$Source,[string]$Destination,[string]$OwnedRoot) {
  Assert-NotReparsePoint $Source
  [void](Assert-ChildPath $OwnedRoot $Destination)
  if(Test-Path -LiteralPath $Destination){throw 'FROZEN_FIXTURE_DESTINATION_EXISTS'}
  [void][IO.Directory]::CreateDirectory($Destination)
  $stack=[Collections.Generic.Stack[string]]::new();$stack.Push($Source)
  $items=[Collections.Generic.List[object]]::new()
  while($stack.Count){foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())){
    $attributes=[IO.File]::GetAttributes($entry)
    if($attributes -band [IO.FileAttributes]::ReparsePoint){throw 'FROZEN_FIXTURE_REPARSE_FORBIDDEN'}
    $relative=[IO.Path]::GetRelativePath($Source,$entry)
    $target=Assert-ChildPath $Destination (Join-Path $Destination $relative)
    if($attributes -band [IO.FileAttributes]::Directory){[void][IO.Directory]::CreateDirectory($target);$stack.Push($entry)}
    else{
      [IO.File]::Copy($entry,$target,$false)
      if(([IO.File]::GetAttributes($target) -band [IO.FileAttributes]::ReadOnly) -ne 0){[IO.File]::SetAttributes($target,([IO.File]::GetAttributes($target) -band (-bnot [IO.FileAttributes]::ReadOnly)))}
      $hash=(Get-FileHash -LiteralPath $entry -Algorithm SHA256).Hash.ToLowerInvariant()
      if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash){throw 'FROZEN_FIXTURE_COPY_BYTES_MISMATCH'}
      $items.Add([ordered]@{path=$relative.Replace('\','/');sha256=$hash})
    }
  }}
  return [pscustomobject]@{count=$items.Count;digest=(Get-Sha256Text (ConvertTo-Json -InputObject @($items|Sort-Object path -CaseSensitive) -Depth 5 -Compress));files=$items.ToArray()}
}

function New-OrdinaryReleased62Fixture([string]$RuntimeRepo,[string]$OwnedRoot) {
  $frozen='672f3cb2301c27ab1a4963cf912dd6378a14a4a0'
  $codeHead=(& git -C $RuntimeRepo rev-parse HEAD).Trim()
  if($LASTEXITCODE -ne 0 -or $codeHead -cnotmatch '^[0-9a-f]{40}$'){throw 'FROZEN_FIXTURE_RUNTIME_HEAD_MISSING'}
  Assert-PrivateAcl $OwnedRoot;Assert-NotReparsePoint $OwnedRoot
  $marker=Join-Path $OwnedRoot 'runner-test-owned.txt'
  if(-not(Test-Path -LiteralPath $marker) -or [IO.File]::ReadAllText($marker).Trim() -cnotmatch '^[0-9a-f]{12}$'){throw 'FROZEN_FIXTURE_OWNERSHIP_MISSING'}
  $mirror=Assert-ChildPath $OwnedRoot (Join-Path $OwnedRoot 'released62-current-runner')
  if(Test-Path -LiteralPath $mirror){throw 'FROZEN_FIXTURE_DESTINATION_EXISTS'}
  [void][IO.Directory]::CreateDirectory($mirror)
  $paths=@(& git -C $RuntimeRepo ls-tree -r --name-only $frozen -- prisma/schema.prisma prisma/migrations)
  if($LASTEXITCODE -ne 0 -or $paths.Count -eq 0){throw 'FROZEN_FIXTURE_SOURCE_UNAVAILABLE'}
  $sourceFiles=[Collections.Generic.List[object]]::new()
  foreach($path in $paths){
    if($path -cne 'prisma/schema.prisma' -and $path -cnotmatch '^prisma/migrations/(migration_lock\.toml|[0-9]{14}_[a-z0-9_]+/migration\.sql)$'){throw 'FROZEN_FIXTURE_PRISMA_PATH_UNREVIEWED'}
    $bytes=Get-FixtureGitBytes $RuntimeRepo $frozen $path
    $target=Assert-ChildPath $mirror (Join-Path $mirror $path)
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
    [IO.File]::WriteAllBytes($target,$bytes)
    $sourceFiles.Add([ordered]@{path=$path;sha256=(Get-Sha256Bytes $bytes)})
  }
  foreach($path in @('package.json','package-lock.json')){
    $bytes=Get-FixtureGitBytes $RuntimeRepo $frozen $path
    $current=Get-FixtureGitBytes $RuntimeRepo $codeHead $path
    if((Get-Sha256Bytes $current) -cne (Get-Sha256Bytes $bytes)){throw 'FROZEN_FIXTURE_LOCKED_DEPENDENCIES_CHANGED'}
    if((Get-Sha256Text ([IO.File]::ReadAllText((Join-Path $RuntimeRepo $path)).Replace("`r`n","`n"))) -cne
       (Get-Sha256Text ([Text.Encoding]::UTF8.GetString($bytes).Replace("`r`n","`n")))){throw 'FROZEN_FIXTURE_WORKING_DEPENDENCIES_CHANGED'}
    [IO.File]::WriteAllBytes((Join-Path $mirror $path),$bytes)
    $sourceFiles.Add([ordered]@{path=$path;sha256=(Get-Sha256Bytes $bytes)})
  }
  [void][IO.Directory]::CreateDirectory((Join-Path $mirror 'scripts'))
  $runnerCopy=Copy-OwnedFixtureTree (Join-Path $RuntimeRepo 'scripts/local-maintenance') (Join-Path $mirror 'scripts/local-maintenance') $OwnedRoot
  $guard='scripts/vercel-migrate.js'
  [IO.File]::Copy((Join-Path $RuntimeRepo $guard),(Join-Path $mirror $guard),$false)
  if((Get-FileHash (Join-Path $RuntimeRepo $guard)).Hash -cne (Get-FileHash (Join-Path $mirror $guard)).Hash){throw 'FROZEN_FIXTURE_GUARD_COPY_MISMATCH'}

  # Never silently relabel a reduced frozen chain as current-chain coverage.
  $currentFiles=@(Get-MigrationFiles $RuntimeRepo)
  $frozenNames=@($paths|Where-Object {$_ -cmatch '^prisma/migrations/[0-9]{14}_[a-z0-9_]+/migration\.sql$'}|ForEach-Object {($_ -split '/')[2]})
  if($frozenNames.Count -ne 55 -or $frozenNames[-1] -cne '20261210090000_case_comment_revisions' -or $currentFiles.Count -ne 56){throw 'FROZEN_FIXTURE_CURRENT_CHAIN_UNREVIEWED'}
  foreach($name in $frozenNames){
    $row=@($currentFiles|Where-Object Name -CEQ $name)
    $bytes=Get-FixtureGitBytes $RuntimeRepo $frozen ('prisma/migrations/'+$name+'/migration.sql')
    if($row.Count -ne 1 -or $row[0].ApprovedSha256 -cne (Get-Sha256Bytes $bytes)){throw 'FROZEN_FIXTURE_CURRENT_CHAIN_UNREVIEWED'}
  }
  $extra=@($currentFiles|Where-Object Name -CNotIn $frozenNames)
  if($extra.Count -ne 1 -or $extra[0].Name -cne '20261215000100_document_cleanup_outbox' -or
      $extra[0].Sha256 -cne '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138'){throw 'FROZEN_FIXTURE_CURRENT_CHAIN_UNREVIEWED'}
  $refused=$false
  try{[void](Test-MigrationSql $extra[0].Path)}catch{if($_.Exception.Message -cne 'LMR:SQL_DOLLAR_QUOTE_UNSUPPORTED'){throw};$refused=$true}
  if(-not $refused){throw 'FROZEN_FIXTURE_GENERIC_OUTBOX_WAS_ALLOWED'}
  $profile=[pscustomobject]@{version=2;stage='runtime-reader';runtimeRole='fixture_runtime_qa';readerRole='fixture_reader_qa';workerRole='fixture_worker_qa'}
  $audit=Test-MigrationSql $extra[0].Path $profile
  if($audit.Sha256 -cne $extra[0].Sha256){throw 'FROZEN_FIXTURE_OUTBOX_AUDIT_PIN_MISMATCH'}
  Write-Output 'PASS current56-file chain separately reconciled; exact66 outbox generic audit refuses, opt-in pin checked; transition remains NO-GO' | Out-Host

  $dependencies=Join-Path $RuntimeRepo 'node_modules'
  # npm lockfile's packages[""] root entry requires a dictionary, not PSCustomObject.
  $lock=Get-Content (Join-Path $mirror 'package-lock.json') -Raw|ConvertFrom-Json -AsHashtable
  # This is the complete declared locked Prisma CLI runtime dependency closure,
  # not the unrelated Next/browser tree. Real migrate-deploy below must succeed
  # from these regular copies; no NODE_PATH/junction/alternate CLI is installed.
  $closure=@('prisma','@prisma/engines','@prisma/debug','@prisma/fetch-engine','@prisma/get-platform','@prisma/engines-version')
  $dependencyCopies=[Collections.Generic.List[object]]::new()
  [void][IO.Directory]::CreateDirectory((Join-Path $mirror 'node_modules/@prisma'))
  foreach($name in $closure){
    $package=Get-Content (Join-Path $dependencies ($name+'/package.json')) -Raw|ConvertFrom-Json
    $entry=$lock.packages[('node_modules/'+$name)]
    if(-not $entry -or $package.name -cne $name -or $package.version -cne $entry.version -or
        ($name -ceq 'prisma' -and $package.version -cne '5.22.0')){throw 'FROZEN_FIXTURE_PRISMA_VERSION_MISMATCH'}
    $actualDependencies=@(if($package.PSObject.Properties['dependencies'] -and $package.dependencies){$package.dependencies.PSObject.Properties})
    $lockedDependencyCount=if($entry.Contains('dependencies')){$entry.dependencies.Count}else{0}
    if($actualDependencies.Count -ne $lockedDependencyCount){throw 'FROZEN_FIXTURE_DEPENDENCY_CLOSURE_CHANGED'}
    if($package.PSObject.Properties['dependencies'] -and $package.dependencies){foreach($dependency in $package.dependencies.PSObject.Properties){
      if($dependency.Name -cnotin $closure -or -not $entry.Contains('dependencies') -or
          -not $entry.dependencies.Contains($dependency.Name) -or
          $dependency.Value -cne $entry.dependencies[$dependency.Name]){throw 'FROZEN_FIXTURE_DEPENDENCY_CLOSURE_CHANGED'}
    }}
    $copy=Copy-OwnedFixtureTree (Join-Path $dependencies $name) (Join-Path $mirror ('node_modules/'+$name)) $OwnedRoot
    $dependencyCopies.Add([ordered]@{package=$name;version=$package.version;count=$copy.count;digest=$copy.digest})
  }
  $dependencyCount=($dependencyCopies|Measure-Object -Property count -Sum).Sum
  $dependencyDigest=Get-Sha256Text (ConvertTo-Json -InputObject $dependencyCopies.ToArray() -Depth 5 -Compress)
  [IO.File]::WriteAllText((Join-Path $mirror '.gitignore'),"node_modules/`n",[Text.UTF8Encoding]::new($false))
  $provenance=[ordered]@{schemaAndMigrationSource=$frozen;runtimeSource=$codeHead;frozenFiles=$sourceFiles.ToArray();currentRunnerFiles=$runnerCopy.files;currentRunnerDigest=$runnerCopy.digest;lockedPrismaDependencyClosure=$dependencyCopies.ToArray();lockedDependencyCopyDigest=$dependencyDigest;lockedDependencyFiles=$dependencyCount;currentMigrationFiles=$currentFiles.Count;frozenMigrationFiles=$frozenNames.Count;outboxExcludedFromOrdinaryPositiveOnly=$extra[0].Name;outboxGenericAuditRefuses=$true;outboxTransitionReady=$false}
  [IO.File]::WriteAllText((Join-Path $mirror 'FIXTURE_SOURCE.json'),($provenance|ConvertTo-Json -Depth 12),[Text.UTF8Encoding]::new($false))
  foreach($arguments in @(@('init','-q','--template='),@('config','core.hooksPath',(Join-Path $mirror 'no-fixture-hooks')),@('config','commit.gpgsign','false'),@('config','user.name','Synthetic Test'),@('config','user.email','synthetic@example.invalid'),@('config','core.autocrlf','false'),@('add','.'),@('commit','-qm','Owned released62 fixture with exact current Runner'))){
    & git -C $mirror @arguments
    if($LASTEXITCODE -ne 0){throw 'FROZEN_FIXTURE_GIT_CHECKPOINT_FAILED'}
  }
  $head=(& git -C $mirror rev-parse HEAD).Trim()
  foreach($file in $sourceFiles){
    $committed=Get-FixtureGitBytes $mirror $head $file.path
    if((Get-Sha256Bytes $committed) -cne $file.sha256){throw 'FROZEN_FIXTURE_GIT_BYTES_CHANGED'}
  }
  [void](Get-GitCheckpoint $mirror $head $true)
  return [pscustomobject]@{Repo=$mirror;Head=$head;RuntimeSource=$codeHead;SchemaSource=$frozen;RunnerDigest=$runnerCopy.digest;MigrationCount=$frozenNames.Count;DependencyFiles=$dependencyCount}
}
