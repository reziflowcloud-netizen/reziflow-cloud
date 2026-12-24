# Public-CA-only regression. NEVER dot-source or execute the outer window wrapper.
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$source=Join-Path $repo 'scripts/security/run-mcp-own-session-window.ps1'
$tokens=$null;$parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'CA_WRAPPER_SYNTAX_REFUSED'}
$assignments=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:SafeWindowBlockers'},$true))
if($assignments.Count -ne 1){throw 'CA_WRAPPER_ALLOWLIST_SHAPE_REFUSED'}
Invoke-Expression $assignments[0].Extent.Text
foreach($name in @('Stop-Window','Read-CaSet')){
  $definitions=@($ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
  if($definitions.Count -ne 1){throw 'CA_WRAPPER_FUNCTION_SHAPE_REFUSED'}
  Invoke-Expression $definitions[0].Extent.Text
}
$root=[IO.Directory]::CreateTempSubdirectory('legalhub-public-ca-only-803039-')
$ownedPath=$root.FullName
$names=@('lf.pem','crlf.pem','bom.pem','duplicate.pem','extra-content.pem')
$created=[Collections.Generic.List[string]]::new()
$positive=0;$negative=0
try{
  if($root.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'PUBLIC_CA_FIXTURE_REFUSED'}
  $public=[IO.File]::ReadAllText((Join-Path $repo 'certs/supabase-prod-ca-2021.pem')).Replace("`r`n","`n").Trim()+"`n"
  $fixtures=@{
    'lf.pem'=$public
    'crlf.pem'=$public.Replace("`n","`r`n")
    'bom.pem'=([string][char]0xFEFF)+$public
    'duplicate.pem'=$public+$public
    'extra-content.pem'=$public+"`nnot-a-certificate`n"
  }
  foreach($name in $names){
    $path=Join-Path $ownedPath $name
    $bytes=[Text.UTF8Encoding]::new($false,$true).GetBytes($fixtures[$name])
    $file=[IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$file.Write($bytes,0,$bytes.Length)}finally{$file.Dispose()}
    $created.Add($path)
  }
  $approved=Read-CaSet (Join-Path $ownedPath 'lf.pem')
  foreach($name in @('lf.pem','crlf.pem','bom.pem')){
    $actual=Read-CaSet (Join-Path $ownedPath $name)
    if($actual.count -ne 1 -or $actual.count -ne $approved.count -or @(Compare-Object $actual.hashes $approved.hashes -CaseSensitive).Count){throw 'PUBLIC_CA_EQUAL_DER_REFUSED'}
    if($name -eq 'crlf.pem' -and $actual.fileSha256 -eq $approved.fileSha256){throw 'PUBLIC_CA_ACTUAL_BYTE_PIN_NOT_DISTINCT'}
    $positive++
  }
  foreach($name in @('duplicate.pem','extra-content.pem')){
    $refused=$false
    try{Read-CaSet (Join-Path $ownedPath $name)|Out-Null}catch{
      if($_.Exception.Data['LegalHubWindowBlocker'] -cne 'APPROVED_CA_CERTIFICATE_SET_MALFORMED'){throw 'PUBLIC_CA_NEGATIVE_UNCLASSIFIED'}
      $refused=$true
    }
    if(-not $refused){throw 'PUBLIC_CA_NEGATIVE_ACCEPTED'}
    $negative++
  }
  try{Stop-Window 'APPROVED_CA_CERTIFICATE_SET_MISMATCH'}catch{
    if($_.Exception.Data['LegalHubWindowBlocker'] -cne 'APPROVED_CA_CERTIFICATE_SET_MISMATCH'){throw 'PUBLIC_CA_SAFE_CODE_REFUSED'}
  }
  try{Stop-Window 'UNAPPROVED_DYNAMIC_INPUT'}catch{
    if($_.Exception.Data.Contains('LegalHubWindowBlocker')){throw 'PUBLIC_CA_DYNAMIC_CODE_ACCEPTED'}
  }
  [ordered]@{status='PASS';scope='AST-extracted-CA-functions-only';positive=$positive;negative=$negative;sourceSyntax='PASS';actualCrLfBytePinDistinct=$true;profilesRead=0;windowWrappersExecuted=0;intentsAccessed=0;networkCalls=0}|ConvertTo-Json -Compress
}finally{
  $root.Refresh()
  if($root.FullName -ne $ownedPath -or $root.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'PUBLIC_CA_CLEANUP_PATH_REFUSED'}
  foreach($path in $created){
    $item=Get-Item -LiteralPath $path
    if($item.DirectoryName -ne $ownedPath -or $item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'PUBLIC_CA_CLEANUP_FILE_REFUSED'}
    Remove-Item -LiteralPath $path
  }
  if(@(Get-ChildItem -LiteralPath $ownedPath -Force).Count){throw 'PUBLIC_CA_UNEXPECTED_CONTENT_PRESERVED'}
  Remove-Item -LiteralPath $ownedPath
}
