# Closed, opt-in #62/#66 contract. No DDL, provisioning, credential or grant writes.
# Reader v1 stays independent and byte-unchanged. This is not a general SQL parser.
function Get-SplitRoleContract {
  $path=Join-Path $PSScriptRoot 'split-role-v2-contract.json'
  if ((Get-Sha256Text ([IO.File]::ReadAllText($path).Replace("`r`n","`n"))) -cne 'a3129315462e399a1716bb7a31cfe47c65cb7405aa5ba033872fe32edfd8e0cd') { Stop-Maintenance 'SPLIT_ROLE_V2_SOURCE_DRIFT' }
  return Get-Content -LiteralPath $path -Raw -Encoding UTF8|ConvertFrom-Json
}

function Assert-SplitRoleProfile([object]$Profile) {
  $code='SPLIT_ROLE_V2_PROFILE_UNPROVEN'
  if(-not $Profile -or @($Profile.PSObject.Properties).Count -ne 5 -or
      -not $Profile.PSObject.Properties['version'] -or
      ($Profile.version -isnot [int] -and $Profile.version -isnot [long]) -or $Profile.version -ne 2 -or
      -not $Profile.PSObject.Properties['stage'] -or $Profile.stage -cnotin @('runtime-reader','split-outbox')){Stop-Maintenance $code}
  $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach($field in @('runtimeRole','readerRole','workerRole')){
    if(-not $Profile.PSObject.Properties[$field] -or $Profile.$field -isnot [string] -or
        $Profile.$field -cnotmatch '^[a-z][a-z0-9_]{2,62}$' -or
        $Profile.$field -cin @('public','postgres','anon','authenticated','service_role','restore_admin') -or
        -not $seen.Add($Profile.$field)){Stop-Maintenance $code}
  }
}

function Assert-SplitRoleSourcePins {
  $spec=Get-SplitRoleContract
  $repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
  # Dollar-quoted migration is marked -text. EOL conversion is NOT allowed here.
  $migration=Join-Path $repo 'prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql'
  if($spec.version -ne 2 -or $spec.source -cne '62a6e7b218799b1822ca856bbd44232e0f167a8a' -or
      $spec.migrationSha256 -cne '0add7f9706b800330d9fca5e04fa4fe231fc2b5392c6993e596c822814ff7138' -or
      (Get-Sha256Bytes ([IO.File]::ReadAllBytes($migration))) -cne $spec.migrationSha256){Stop-Maintenance 'SPLIT_ROLE_V2_SOURCE_DRIFT'}
  $runtimeSql=Join-Path $repo 'tests/local-maintenance/split-role-v2/crm-runtime-rls-profile.sql'
  if($spec.runtimePolicySqlSha256Lf -cne '618371bde8cb9c7a29fe0a5c172197aaf9d77518b7cc1b62001f350f981eb98c' -or
      (Get-Sha256Text ([IO.File]::ReadAllText($runtimeSql).Replace("`r`n","`n"))) -cne $spec.runtimePolicySqlSha256Lf){Stop-Maintenance 'SPLIT_ROLE_V2_SOURCE_DRIFT'}
  $readerSql=Join-Path $repo 'tests/local-maintenance/split-role-v2/mcp-crm-reader-reviewed.sql'
  if($spec.readerGrantSqlSha256Lf -cne 'a26228b05c64a9992d1e9157b355cdf956ccbd9ccd30bdc679221fd7124ac690' -or
      (Get-Sha256Text ([IO.File]::ReadAllText($readerSql).Replace("`r`n","`n"))) -cne $spec.readerGrantSqlSha256Lf){Stop-Maintenance 'SPLIT_ROLE_V2_SOURCE_DRIFT'}
  $roleSql=Join-Path $repo 'scripts/security/cleanup-role-profile.sql'
  if($spec.cleanupRoleSqlSha256Lf -cne '64f9f9d39faa5ecc7b136e4207869a90a4ce0fff6ace5b04736848ac10084fac' -or
      (Get-Sha256Text ([IO.File]::ReadAllText($roleSql).Replace("`r`n","`n"))) -cne $spec.cleanupRoleSqlSha256Lf){Stop-Maintenance 'SPLIT_ROLE_V2_SOURCE_DRIFT'}
}

function Assert-SplitRolePolicyContract([object]$Proof,[object]$Profile,[bool]$Exact66DenyAll=$false) {
  if ($Exact66DenyAll -and $Profile.stage -cne 'runtime-reader') { Stop-Maintenance 'OUTBOX_BOUNDARY_PROFILE_REQUIRED' }
  Assert-SplitRoleProfile $Profile
  Assert-SplitRoleSourcePins
  $code='SPLIT_ROLE_V2_POLICY_UNPROVEN';$spec=Get-SplitRoleContract
  $expected=[Collections.Generic.List[object]]::new()
  $runtime="(CURRENT_USER = '$($Profile.runtimeRole)'::name)"
  $reader="(CURRENT_USER = '$($Profile.readerRole)'::name)"
  $worker="(CURRENT_USER = '$($Profile.workerRole)'::name)"
  foreach($t in $spec.runtimeTables){$expected.Add([pscustomobject]@{name='legalhub_runtime_v1';table=$t;command='*';permissive=$true;roles='{0}';using=$runtime;check=$runtime})}
  foreach($t in $spec.readerTables){$expected.Add([pscustomobject]@{name='legalhub_reader_v1';table=$t;command='r';permissive=$true;roles='{0}';using=$reader;check=$null})}
  $enqueue="((CURRENT_USER = '$($Profile.runtimeRole)'::name) AND (`"organizationId`" = current_setting('legalhub.cleanup_organization'::text, true)) AND (status = 'pending'::text) AND (attempts = 0) AND (`"leaseUntil`" IS NULL) AND (`"leaseToken`" IS NULL) AND (`"lastError`" IS NULL) AND (length(`"encryptedPayload`") > 0))"
  if ($Profile.stage -ceq 'split-outbox') {
  $expected.Add([pscustomobject]@{name='cleanup_runtime_enqueue';table='DocumentCleanupJob';command='a';permissive=$true;roles='{0}';using=$null;check=$enqueue})
  $expected.Add([pscustomobject]@{name='cleanup_worker_select';table='DocumentCleanupJob';command='r';permissive=$true;roles='{0}';using=$worker;check=$null})
  $expected.Add([pscustomobject]@{name='cleanup_worker_update';table='DocumentCleanupJob';command='w';permissive=$true;roles='{0}';using=$worker;check=$worker})
  }
  if(($Proof.policies -isnot [int] -and $Proof.policies -isnot [long]) -or $Proof.policies -ne $expected.Count -or
      -not $Proof.PSObject.Properties['policyDefinitions'] -or @($Proof.policyDefinitions).Count -ne $expected.Count){Stop-Maintenance $code}
  $descs=@($Proof.descriptors|Where-Object kind -CEQ 'policy')
  if($descs.Count -ne $expected.Count){Stop-Maintenance $code}
  foreach($e in $expected){
    $rows=@($Proof.policyDefinitions|Where-Object {$_.name -ceq $e.name -and $_.table -ceq $e.table})
    $d=@($descs|Where-Object name -CEQ ($e.table+'.'+$e.name))
    if($rows.Count -ne 1 -or $d.Count -ne 1){Stop-Maintenance $code}
    try{$decoded=$d[0].definition|ConvertFrom-Json -ErrorAction Stop}catch{Stop-Maintenance $code}
    foreach($p in @($rows[0],$decoded)){
      if(@($p.PSObject.Properties).Count -ne 7){Stop-Maintenance $code}
      foreach($f in @('name','table','command','permissive','roles','using','check')){
        if(-not $p.PSObject.Properties[$f] -or $p.$f -cne $e.$f){Stop-Maintenance $code}
      }
      if($p.permissive -isnot [bool]){Stop-Maintenance $code}
    }
  }
  $tables=@($spec.crud)+@($spec.history)+@('_prisma_migrations');if($Profile.stage -ceq 'split-outbox' -or $Exact66DenyAll){$tables+=@('DocumentCleanupJob')}
  $flags=@($Proof.descriptors|Where-Object kind -CEQ 'table_flags')
  if($flags.Count -ne $tables.Count){Stop-Maintenance $code}
  foreach($t in $tables){
    $rows=@($flags|Where-Object name -CEQ $t);if($rows.Count -ne 1){Stop-Maintenance $code}
    $f=$rows[0].definition|ConvertFrom-Json
    $rls=$t -cin (@($spec.runtimeTables)+@('_prisma_migrations','DocumentCleanupJob'))
    if($f.persistence -cne 'p' -or $f.rls -isnot [bool] -or $f.rls -ne $rls -or
        $f.forceRls -isnot [bool] -or $f.forceRls -ne ($t -ceq 'DocumentCleanupJob') -or
        $null -ne $f.options -or $f.replicaIdentity -cne 'd'){Stop-Maintenance $code}
  }
}

function Get-SplitRoleCapabilitySql([object]$Profile) {
  Assert-SplitRoleProfile $Profile
  $sql=@'
WITH selected(kind,name) AS (VALUES ('runtime','__RUNTIME__'),('reader','__READER__'),('worker','__WORKER__')),
roles AS (
 SELECT s.kind,r.oid,r.rolname,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolreplication,r.rolbypassrls,r.rolinherit,r.rolcanlogin,
   (SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid) AS memberships,
   (SELECT count(*) FROM pg_class WHERE relowner=r.oid)+(SELECT count(*) FROM pg_proc WHERE proowner=r.oid)+
     (SELECT count(*) FROM pg_namespace WHERE nspowner=r.oid) AS ownership,
   (SELECT count(*) FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a WHERE (a.grantee IN (0,r.oid) OR d.defaclrole=r.oid) AND d.defaclobjtype IN ('r','S') AND d.defaclnamespace IN (0,'public'::regnamespace)) AS defaultacls,
   has_schema_privilege(r.oid,'public','USAGE') AS usage,has_schema_privilege(r.oid,'public','CREATE') AS "create",has_database_privilege(r.oid,current_database(),'CREATE') AS "createDatabaseObjects"
 FROM selected s JOIN pg_roles r ON r.rolname=s.name
), tablecaps AS (
 SELECT r.kind,c.relname AS name,p.privilege,has_table_privilege(r.oid,c.oid,p.privilege) AS allowed
 FROM roles r CROSS JOIN pg_class c CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(privilege)
 WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
), columncaps AS (
 SELECT r.kind,c.relname AS name,a.attname AS "column",p.privilege,has_column_privilege(r.oid,c.oid,a.attnum,p.privilege) AS allowed
 FROM roles r CROSS JOIN pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
 CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) p(privilege)
 WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped
), sequencecaps AS (
 SELECT r.kind,c.relname AS name,p.privilege,has_sequence_privilege(r.oid,c.oid,p.privilege) AS allowed
 FROM roles r CROSS JOIN pg_class c CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) p(privilege)
 WHERE c.relnamespace='public'::regnamespace AND c.relkind='S'
)
SELECT json_build_object(
 'roles',(SELECT json_agg(json_build_object('kind',kind,'superuser',rolsuper,'createDb',rolcreatedb,'createRole',rolcreaterole,
   'replication',rolreplication,'bypassRls',rolbypassrls,'inherit',rolinherit,'memberships',memberships,'ownership',ownership,
   'defaultAcls',defaultacls,'login',rolcanlogin,'usage',usage,'create',"create",'createDatabaseObjects',"createDatabaseObjects") ORDER BY kind COLLATE "C") FROM roles),
 'tables',(SELECT json_agg(t ORDER BY kind COLLATE "C",name COLLATE "C",privilege COLLATE "C") FROM tablecaps t),
 'columnCount',(SELECT count(*) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped),
 'columns',(SELECT json_agg(t ORDER BY kind COLLATE "C",name COLLATE "C","column" COLLATE "C",privilege COLLATE "C") FROM columncaps t),
 'sequences',COALESCE((SELECT json_agg(t ORDER BY kind COLLATE "C",name COLLATE "C",privilege COLLATE "C") FROM sequencecaps t),'[]'::json),
 'outboxPublicGrants',(SELECT count(*) FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
   WHERE c.oid=to_regclass('public."DocumentCleanupJob"') AND a.grantee=0),
 'outboxManagedGrants',(SELECT count(*) FROM pg_roles r WHERE r.rolname IN('anon','authenticated','service_role') AND
   (has_table_privilege(r.oid,to_regclass('public."DocumentCleanupJob"'),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') OR
    has_any_column_privilege(r.oid,to_regclass('public."DocumentCleanupJob"'),'SELECT,INSERT,UPDATE,REFERENCES')))
)::jsonb::text
'@
  return $sql.Replace('__RUNTIME__',$Profile.runtimeRole).Replace('__READER__',$Profile.readerRole).Replace('__WORKER__',$Profile.workerRole)
}

function Assert-SplitRoleCapabilities([object]$Proof,[object]$Profile,[bool]$Exact66DenyAll=$false) {
  if ($Exact66DenyAll -and $Profile.stage -cne 'runtime-reader') { Stop-Maintenance 'OUTBOX_BOUNDARY_PROFILE_REQUIRED' }
  Assert-SplitRoleProfile $Profile
  $code='SPLIT_ROLE_V2_PRIVILEGES_UNPROVEN';$spec=Get-SplitRoleContract
  foreach($field in @('roles','tables','columns','columnCount','sequences','outboxPublicGrants','outboxManagedGrants')){
    if(-not $Proof -or -not $Proof.PSObject.Properties[$field]){Stop-Maintenance $code}
  }
  if(@($Proof.roles).Count -ne 3 -or $Proof.outboxPublicGrants -ne 0 -or $Proof.outboxManagedGrants -ne 0){Stop-Maintenance $code}
  foreach($kind in @('runtime','reader','worker')){
    $roles=@($Proof.roles|Where-Object kind -CEQ $kind);if($roles.Count -ne 1){Stop-Maintenance $code};$r=$roles[0]
    foreach($f in @('superuser','createDb','createRole','replication','bypassRls','inherit','create','createDatabaseObjects')){if($r.$f -isnot [bool] -or $r.$f){Stop-Maintenance $code}}
    foreach($f in @('memberships','ownership','defaultAcls')){if(($r.$f -isnot [int] -and $r.$f -isnot [long]) -or $r.$f -ne 0){Stop-Maintenance $code}}
    if($r.login -isnot [bool] -or -not $r.login -or $r.usage -isnot [bool] -or -not $r.usage){Stop-Maintenance $code}
  }
  $tables=@($spec.crud)+@($spec.history)+@('_prisma_migrations');if($Profile.stage -ceq 'split-outbox' -or $Exact66DenyAll){$tables+=@('DocumentCleanupJob')}
  if(@($Proof.tables).Count -ne 3*$tables.Count*8){Stop-Maintenance $code}
  $tableMap=@{}
  foreach($row in @($Proof.tables)){
    $kind=$row.kind;$t=$row.name;$priv=$row.privilege;$key=$kind+'|'+$t+'|'+$priv
    if($kind -cnotin @('runtime','reader','worker') -or $t -cnotin $tables -or $priv -cnotin @('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN') -or $tableMap.ContainsKey($key)){Stop-Maintenance $code}
    $allow=($kind -ceq 'runtime' -and (($t -cin $spec.crud -and $priv -cin @('SELECT','INSERT','UPDATE','DELETE')) -or ($t -cin $spec.history -and $priv -cin @('SELECT','INSERT')) -or ($t -ceq 'DocumentCleanupJob' -and $priv -ceq 'INSERT' -and -not $Exact66DenyAll))) -or
      ($kind -ceq 'worker' -and $t -ceq 'DocumentCleanupJob' -and $priv -ceq 'SELECT' -and -not $Exact66DenyAll)
    if($row.allowed -isnot [bool] -or $row.allowed -ne $allow){Stop-Maintenance $code}
    $tableMap[$key]=$row.allowed
  }
  $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
  foreach($c in @($Proof.columns)){
    if($c.name -cnotin $tables -or $c.kind -cnotin @('runtime','reader','worker') -or $c.privilege -cnotin @('SELECT','INSERT','UPDATE','REFERENCES') -or
        $c.allowed -isnot [bool] -or -not $seen.Add($c.kind+'|'+$c.name+'|'+$c.column+'|'+$c.privilege)){Stop-Maintenance $code}
    $readerAllow=$c.kind -ceq 'reader' -and $c.privilege -ceq 'SELECT' -and $spec.readerColumns.PSObject.Properties[$c.name] -and $c.column -cin $spec.readerColumns.($c.name)
    $allow=$tableMap[$c.kind+'|'+$c.name+'|'+$c.privilege] -or $readerAllow -or ($c.kind -ceq 'worker' -and $c.name -ceq 'DocumentCleanupJob' -and $c.privilege -ceq 'UPDATE' -and $c.column -cin $spec.workerUpdateColumns -and -not $Exact66DenyAll)
    if($c.allowed -ne $allow){Stop-Maintenance $code}
  }
  if(($Proof.columnCount -isnot [int] -and $Proof.columnCount -isnot [long]) -or $Proof.columnCount -le 0 -or @($Proof.columns).Count -ne 12*$Proof.columnCount){Stop-Maintenance $code}
  foreach($group in @($Proof.columns|Group-Object name,column)){if($group.Count -ne 12){Stop-Maintenance $code}}
  if(@($Proof.sequences).Count -ne (9*@($spec.sequences).Count)){Stop-Maintenance $code}
  foreach($s in @($Proof.sequences)){
    $allow=$s.kind -ceq 'runtime' -and $s.privilege -ceq 'USAGE'
    if($s.name -cnotin $spec.sequences -or $s.kind -cnotin @('runtime','reader','worker') -or $s.privilege -cnotin @('USAGE','SELECT','UPDATE') -or
        $s.allowed -isnot [bool] -or $s.allowed -ne $allow -or -not $seen.Add($s.kind+'|sequence|'+$s.name+'|'+$s.privilege)){Stop-Maintenance $code}
  }
}

function Get-SplitRoleCapabilityDigest([object]$Config,[Uri]$Uri) {
  Assert-SplitRoleProfile $Config.splitRolePolicyProfile
  Assert-SplitRoleSourcePins
  $proof=Invoke-ReadOnlyQuery $Config $Uri (Get-SplitRoleCapabilitySql $Config.splitRolePolicyProfile) 'SPLIT_ROLE_V2_PRIVILEGE_QUERY_FAILED'|ConvertFrom-Json
  Assert-SplitRoleCapabilities $proof $Config.splitRolePolicyProfile
  return Get-Sha256Text (ConvertTo-Json -InputObject $proof -Depth 12 -Compress)
}
