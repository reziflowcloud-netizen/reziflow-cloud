$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
. (Join-Path $repo 'scripts/local-maintenance/core.ps1')
Push-Location $repo
$qaDir=Join-Path ([IO.Path]::GetTempPath()) ('case-comments-compat-'+[Guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $qaDir)
Set-PrivateAcl $qaDir
$config=[pscustomobject]@{targetKind='synthetic';privateDirectory=$qaDir;postgresBin='C:\Program Files\PostgreSQL\18\bin';nodeBin=(Split-Path (Get-Command node.exe).Source);applicationRole='restore_admin'}
$old=$env:COMMENT_COMPAT_OLD_CHECKOUT
if(!$old){throw 'Set COMMENT_COMPAT_OLD_CHECKOUT to a checkout of the released application with Prisma Client generated'}
if((git -C $old rev-parse 'HEAD^{tree}') -ne (git rev-parse 'origin/main^{tree}')){throw 'Wrong old checkout tree'}
$source=$null
try {
 $source=New-DisposableCluster $config ('commentcompat'+[Guid]::NewGuid().ToString('N').Substring(0,8))
 if($source.Uri.Host -cne '127.0.0.1' -or $source.Port -eq 5432){throw 'Not disposable'}
 $env:COMMENT_COMPAT_QA_URL=$source.Uri.AbsoluteUri
 $env:COMMENT_COMPAT_OLD_CHECKOUT=$old
 $env:DATABASE_URL=$source.Uri.AbsoluteUri
 $env:DIRECT_URL=$source.Uri.AbsoluteUri
 $fixture=Join-Path $qaDir 'baseline'
 [void](New-Item -ItemType Directory $fixture)
 [void](New-Item -ItemType Directory (Join-Path $fixture 'migrations'))
 Copy-Item (Join-Path $repo 'prisma/schema.prisma') (Join-Path $fixture 'schema.prisma')
 Copy-Item (Join-Path $repo 'prisma/migrations/migration_lock.toml') (Join-Path $fixture 'migrations/migration_lock.toml')
 foreach($item in @(Get-MigrationFiles $repo) | Where-Object Name -ne '20261210090000_case_comment_revisions'){
  $folder=Join-Path $fixture ('migrations/'+$item.Name)
  [void](New-Item -ItemType Directory $folder)
  [IO.File]::WriteAllBytes((Join-Path $folder 'migration.sql'),(Get-ApprovedMigrationBytes $repo $item.Name))
 }
 $out=@(& node node_modules/prisma/build/index.js migrate deploy --schema (Join-Path $fixture 'schema.prisma') 2>$null)
 if($LASTEXITCODE){throw 'Synthetic baseline fixtures failed'}
 node tests/case-comments/old-client.mjs before
 if($LASTEXITCODE){throw 'Synthetic legacy fixture failed'}
 Invoke-DisposableMigration $config $source $repo
 $ledger=@(Get-ProductionLedger $config $source.Uri)
 [void](Compare-MigrationLedger @(Get-MigrationFiles $repo) $ledger @())
 node tests/case-comments/old-client.mjs after
 if($LASTEXITCODE){throw 'Old client compatibility FAILED'}
 node tests/case-comments/postgres.mjs --runner-migrated-fixture
 if($LASTEXITCODE){throw 'New app compatibility FAILED'}
}finally{
 if($source){Stop-DisposableCluster $config $source}
 Pop-Location
}
