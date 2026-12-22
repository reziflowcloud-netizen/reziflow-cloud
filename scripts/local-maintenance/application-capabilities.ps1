# Metadata only: seal the effective app authority alongside database identity.
# No application data, sequence mutation, role changes or privilege repair.
function Get-ApplicationCapabilityDigest([object]$Config, [Uri]$Uri) {
  $sql = @'
SELECT jsonb_build_object(
 'role',(SELECT jsonb_build_object('oid',oid::text,'name',rolname,'super',rolsuper,'inherit',rolinherit,
   'createdb',rolcreatedb,'createrole',rolcreaterole,'replication',rolreplication,'bypass',rolbypassrls)
   FROM pg_roles WHERE rolname=current_user),
 'memberships',COALESCE((SELECT jsonb_agg(rolname ORDER BY rolname COLLATE "C") FROM pg_roles
   WHERE oid<>(SELECT oid FROM pg_roles WHERE rolname=current_user) AND pg_has_role(current_user,oid,'MEMBER')),'[]'::jsonb),
 'database',jsonb_build_object('create',has_database_privilege(current_database(),'CREATE'),'temp',has_database_privilege(current_database(),'TEMP')),
 'schemas',COALESCE((SELECT jsonb_agg(jsonb_build_array(nspname,has_schema_privilege(oid,'USAGE'),has_schema_privilege(oid,'CREATE'),nspowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)) ORDER BY nspname COLLATE "C")
   FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema'),'[]'::jsonb),
 'relations',COALESCE((SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user),
   CASE WHEN c.relkind='S' THEN jsonb_build_array(has_sequence_privilege(c.oid,'USAGE'),has_sequence_privilege(c.oid,'SELECT'),has_sequence_privilege(c.oid,'UPDATE'))
   ELSE jsonb_build_array(has_table_privilege(c.oid,'SELECT'),has_table_privilege(c.oid,'INSERT'),has_table_privilege(c.oid,'UPDATE'),has_table_privilege(c.oid,'DELETE'),has_table_privilege(c.oid,'TRUNCATE'),has_table_privilege(c.oid,'REFERENCES'),has_table_privilege(c.oid,'TRIGGER')) END)
   ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C") FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN('r','p','v','m','S','f')),'[]'::jsonb),
 'columns',COALESCE((SELECT jsonb_agg(jsonb_build_array(c.relname,a.attname,has_column_privilege(c.oid,a.attnum,'SELECT'),has_column_privilege(c.oid,a.attnum,'INSERT'),has_column_privilege(c.oid,a.attnum,'UPDATE'),has_column_privilege(c.oid,a.attnum,'REFERENCES')) ORDER BY c.relname COLLATE "C",a.attname COLLATE "C") FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relnamespace='public'::regnamespace AND c.relkind IN('r','p','v','m','f') AND a.attnum>0 AND NOT a.attisdropped),'[]'::jsonb),
 'routines',COALESCE((SELECT jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),has_function_privilege(p.oid,'EXECUTE'),p.proowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)) ORDER BY n.nspname COLLATE "C",p.proname COLLATE "C",pg_get_function_identity_arguments(p.oid) COLLATE "C") FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema')),'[]'::jsonb),
 'defaultAcl',COALESCE((SELECT jsonb_agg(jsonb_build_array(pg_get_userbyid(d.defaclrole),COALESCE(n.nspname,''),d.defaclobjtype,d.defaclacl::text) ORDER BY pg_get_userbyid(d.defaclrole) COLLATE "C",COALESCE(n.nspname,'') COLLATE "C",d.defaclobjtype) FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace),'[]'::jsonb)
)::text
'@
  try {
    $result = Invoke-ReadOnlyQuery $Config $Uri $sql 'APPLICATION_CAPABILITIES_UNPROVEN'
    $proof = $result | ConvertFrom-Json
    if (-not $proof.role -or $proof.role.name -cne $Config.applicationRole) { Stop-Maintenance 'APPLICATION_CAPABILITIES_UNPROVEN' }
    return Get-Sha256Text $result
  } catch {
    if ($_.Exception.Message -like 'LMR:*') { throw }
    Stop-Maintenance 'APPLICATION_CAPABILITIES_UNPROVEN'
  }
}
