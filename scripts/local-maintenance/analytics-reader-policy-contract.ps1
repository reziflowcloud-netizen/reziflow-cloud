# Exact optional contract for the currently prepared seven reader-only policies.
# No DDL/grants, no runtime/outbox policy support, no broad SQL parser.
function Assert-AnalyticsReaderPolicyContract([object]$Proof,[object]$Profile=$null) {
  $code='STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'
  if(($Proof.policies -isnot [int] -and $Proof.policies -isnot [long]) -or $Proof.policies -lt 0){Stop-Maintenance $code}
  $policies=@();if($Proof.PSObject.Properties['policyDefinitions']){$policies=@($Proof.policyDefinitions)}
  $descs=@($Proof.descriptors|Where-Object kind -CEQ 'policy')
  if(-not $Profile){if($Proof.policies -ne 0 -or $policies.Count -ne 0 -or $descs.Count -ne 0){Stop-Maintenance $code};return}
  if(@($Profile.PSObject.Properties).Count -ne 2 -or -not $Profile.PSObject.Properties['version'] -or
      $Profile.version -isnot [int] -or $Profile.version -ne 1 -or -not $Profile.PSObject.Properties['readerRole'] -or
      $Profile.readerRole -isnot [string] -or $Profile.readerRole -cnotmatch '^[a-z][a-z0-9_]{2,62}$' -or
      $Profile.readerRole -cin @('public','postgres','anon','authenticated','service_role')){Stop-Maintenance $code}
  if($Proof.policies -ne 7 -or $policies.Count -ne 7 -or $descs.Count -ne 7){Stop-Maintenance $code}
  foreach($p in $policies){foreach($f in @('name','table','command','permissive','roles','using','check')){if(-not $p -or -not $p.PSObject.Properties[$f]){Stop-Maintenance $code}}}
  foreach($table in @('Organization','User','Lead','Client','Case','Service','Task')){
    $rows=@($policies|Where-Object {$_.name -ceq 'legalhub_reader_v1' -and $_.table -ceq $table})
    $d=@($descs|Where-Object name -CEQ ($table+'.legalhub_reader_v1'))
    if($rows.Count -ne 1 -or $d.Count -ne 1){Stop-Maintenance $code};$p=$rows[0]
    $expr="(CURRENT_USER = '$($Profile.readerRole)'::name)"
    if($p.command -cne 'r' -or $p.permissive -isnot [bool] -or -not $p.permissive -or
        $p.roles -cne '{0}' -or $p.using -cne $expr -or $null -ne $p.check){Stop-Maintenance $code}
    try{$decoded=$d[0].definition|ConvertFrom-Json -ErrorAction Stop}catch{Stop-Maintenance $code}
    foreach($f in @('name','table','command','permissive','roles','using','check')){
      if(-not $decoded.PSObject.Properties[$f] -or $decoded.$f -cne $p.$f){Stop-Maintenance $code}
    }
    $flags=@($Proof.descriptors|Where-Object {$_.kind -ceq 'table_flags' -and $_.name -ceq $table})
    if($flags.Count -ne 1){Stop-Maintenance $code};$flag=$flags[0].definition|ConvertFrom-Json
    if($flag.persistence -cne 'p' -or $flag.rls -isnot [bool] -or -not $flag.rls -or
        $flag.forceRls -isnot [bool] -or $flag.forceRls -or $null -ne $flag.options){Stop-Maintenance $code}
  }
}
