# Run from the repository with PR #33 fetched. Creates a new, separate copy.
param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'LegalHubMaintenance\releases\8425442a9728'))
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $PSVersionTable.PSVersion.Major -lt 7) { throw 'Windows PowerShell Core 7 required' }
$pin = '8425442a972891ed843ef3c944c17b2889da3832'
$source = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$dest = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $dest) { throw 'Destination exists. Inspect before reuse.' }
if ($dest.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Install outside source' }
function GitChecked {
  $result = & git @args
  if ($LASTEXITCODE -ne 0) { throw 'Git verification failed' }
  return $result
}
if ((GitChecked -C $source rev-parse --verify "$pin^{commit}") -ne $pin) { throw 'Missing reviewed commit' }
GitChecked clone --local --no-hardlinks --no-checkout --no-tags -- $source $dest
GitChecked -C $dest remote remove origin
GitChecked -C $dest -c core.autocrlf=false checkout --detach $pin
function Assert-Release {
  if ((GitChecked -C $dest rev-parse HEAD) -ne $pin) { throw 'Unexpected revision' }
  if (GitChecked -C $dest status --porcelain --untracked-files=all) { throw 'Unexpected changes' }
  $paths = @(GitChecked -C $dest ls-tree -r --name-only HEAD -- scripts/local-maintenance)
  if ($paths -notcontains 'scripts/local-maintenance/runner.ps1') { throw 'Runner absent' }
  foreach ($file in $paths) {
    $expected = GitChecked -C $dest rev-parse "HEAD:$file"
    if ((GitChecked -C $dest hash-object --no-filters -- $file) -ne $expected) { throw "Byte mismatch $file" }
  }
}
Assert-Release
Push-Location $dest
try {
  & npm.cmd ci --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
} finally { Pop-Location }
Assert-Release
Write-Output "PASS side-by-side Runner source and locked dependencies $pin"
