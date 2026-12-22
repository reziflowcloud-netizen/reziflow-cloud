# Closed optional profile for the observed legacy CRM RLS baseline. No DDL or
# grants run here. Unknown policies still fail closed through the cleanup guard.
function Assert-PublicPolicyContracts([object]$Proof,[object]$CleanupProfile=$null,[object]$CrmProfile=$null) {
  $code='STRUCTURE_EXTENSION_DEPENDENCY_UNPROVEN'
  if (($Proof.policies -isnot [int] -and $Proof.policies -isnot [long]) -or $Proof.policies -lt 0) { Stop-Maintenance $code }
  $all=@()
  if($Proof.PSObject.Properties['policyDefinitions']){$all=@($Proof.policyDefinitions)}
  foreach($p in $all){foreach($f in @('name','table','command','permissive','roles','using','check')){if(-not $p.PSObject.Properties[$f]){Stop-Maintenance $code}}}
  $crm=@($all|Where-Object {$_.name -cin @('legalhub_runtime_v1','legalhub_reader_v1')})
  if(-not $crm.Count -and -not $CrmProfile){Assert-CleanupPolicyContract $Proof $CleanupProfile;return}
  if(-not $CrmProfile -or -not $CrmProfile.PSObject.Properties['version'] -or
      $CrmProfile.version -isnot [int] -or $CrmProfile.version -ne 1 -or
      -not $CrmProfile.PSObject.Properties['runtimeRole'] -or -not $CrmProfile.PSObject.Properties['readerRole']){Stop-Maintenance $code}
  foreach($r in @($CrmProfile.runtimeRole,$CrmProfile.readerRole)){
    if($r -isnot [string] -or $r -cnotmatch '^[a-z][a-z0-9_]{2,62}$' -or $r -cin @('public','postgres','anon','authenticated','service_role')){Stop-Maintenance $code}
  }
  if($CrmProfile.runtimeRole -ceq $CrmProfile.readerRole){Stop-Maintenance $code}
  if($CleanupProfile -and ($CleanupProfile.runtimeRole -cne $CrmProfile.runtimeRole -or $CleanupProfile.workerRole -ceq $CrmProfile.readerRole)){Stop-Maintenance $code}
  $runtimeTables=@('Case','CaseCustomDate','CaseDocument','CaseOption','CaseStatus','Client','ClientFamilyLink','ClientPhone','Comment','CustomField','CustomFieldValue','CustomSection','DocUpdate','Document','DocumentTemplate','Employee','Lead','LeadContactHistory','LeadMessage','LeadPhone','LeadStatus','LeadWebhookLog','Organization','Payment','Service','StatusHistory','Task','TaskPriority','TravelHistory','UiSectionSetting','User')
  $readerTables=@('Organization','User','Lead','Client','Case','Service','Task')
  if($crm.Count -ne 38){Stop-Maintenance $code}
  $keys=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach($spec in @(@('legalhub_runtime_v1',$runtimeTables,'*',$CrmProfile.runtimeRole),@('legalhub_reader_v1',$readerTables,'r',$CrmProfile.readerRole))){
    foreach($table in $spec[1]){
      $rows=@($crm|Where-Object {$_.name -ceq $spec[0] -and $_.table -ceq $table})
      $key=$table+'.'+$spec[0];[void]$keys.Add($key)
      $descs=@($Proof.descriptors|Where-Object {$_.kind -ceq 'policy' -and $_.name -ceq $key})
      if($rows.Count -ne 1 -or $descs.Count -ne 1){Stop-Maintenance $code}
      $p=$rows[0];$expr="(CURRENT_USER = '$($spec[3])'::name)"
      $check=if($spec[2] -ceq '*'){$expr}else{$null}
      if($p.command -cne $spec[2] -or $p.permissive -isnot [bool] -or -not $p.permissive -or
          $p.roles -cne '{0}' -or $p.using -cne $expr -or $p.check -cne $check){Stop-Maintenance $code}
      $d=$descs[0].definition|ConvertFrom-Json
      foreach($f in @('name','table','command','permissive','roles','using','check')){if(-not $d.PSObject.Properties[$f] -or $d.$f -cne $p.$f){Stop-Maintenance $code}}
      $flags=@($Proof.descriptors|Where-Object {$_.kind -ceq 'table_flags' -and $_.name -ceq $table})
      if($flags.Count -ne 1){Stop-Maintenance $code};$flag=$flags[0].definition|ConvertFrom-Json
      if($flag.persistence -cne 'p' -or $flag.rls -isnot [bool] -or -not $flag.rls -or $flag.forceRls -isnot [bool] -or $flag.forceRls -or $null -ne $flag.options){Stop-Maintenance $code}
    }
  }
  # Validate all remaining policies with the existing exact outbox contract.
  # The ORIGINAL full descriptors remain in the sealed restore fingerprint.
  $rest=$Proof.PSObject.Copy();$rest.policies=$Proof.policies-$crm.Count
  $rest.policyDefinitions=@($all|Where-Object {$_.name -cnotin @('legalhub_runtime_v1','legalhub_reader_v1')})
  $rest.descriptors=@($Proof.descriptors|Where-Object {-not($_.kind -ceq 'policy' -and $keys.Contains($_.name))})
  if($CleanupProfile -and $rest.policies -ne 3){Stop-Maintenance $code}
  Assert-CleanupPolicyContract $rest $CleanupProfile
}
