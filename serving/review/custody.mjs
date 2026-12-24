// Review-only. The verifier is provisioned out of band by the test controller.
// No key, trust root or control-plane endpoint is discovered from the workload.
import {verify} from 'node:crypto'
import {z} from 'zod'
const oid=z.string().regex(/^[1-9][0-9]*$/)
const role=z.strictObject({id:oid,name:z.string().min(1)})
const target=z.strictObject({
  system:oid,database:z.string().min(1),databaseOid:oid,
  admin:role,grantor:role,runtime:role,publisher:role
})
const proof=z.strictObject({
  scope:z.literal('isolated-private-review-v1'),target,
  dedicated:z.literal(true),sharedCrm:z.literal(false),workloadAdminAccess:z.literal(false),
  issued:z.number().int(),expires:z.number().int(),challenge:z.string().regex(/^[a-f0-9]{64}$/)
})
const reject=()=>{throw Error('UNPROVEN_ADMIN_CUSTODY')}
export async function reviewCustody(tx,anchor,attestation){
  if(process.env.VERCEL||process.env.GITHUB_ACTIONS!=='true'||anchor?.key?.asymmetricKeyType!=='ed25519'||
     !attestation||!verify(null,Buffer.from(attestation.payload),anchor.key,attestation.signature))reject()
  const claim=proof.parse(JSON.parse(attestation.payload)),pin=target.parse(anchor.target)
  if(claim.issued>Date.now()||claim.expires<=Date.now()||claim.expires-claim.issued>30000||
     claim.challenge!==anchor.challenge||JSON.stringify(claim.target)!==JSON.stringify(pin))reject()
  const {runtime,publisher,admin,grantor}=pin
  if(new Set([runtime.id,publisher.id,admin.id,grantor.id]).size!==4)reject()
  const [result]=await tx.$queryRaw`
    SELECT current_user=session_user AND current_user=${runtime.name}
      AND current_database()=${pin.database} AND d.oid::text=${pin.databaseOid}
      AND (SELECT system_identifier::text FROM pg_catalog.pg_control_system())=${pin.system}
      AND a.rolname=${admin.name} AND a.rolcreaterole AND NOT a.rolsuper AND NOT a.rolbypassrls
      AND a.rolcanlogin AND g.rolname=${grantor.name} AND g.rolsuper
      AND r.rolname=${runtime.name} AND p.rolname=${publisher.name}
      AND NOT p.rolcanlogin AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE usesysid=p.oid)
      AND NOT EXISTS(SELECT FROM pg_roles x WHERE x.oid IN(r.oid,p.oid)
        AND (x.rolsuper OR x.rolcreaterole OR x.rolcreatedb OR x.rolbypassrls OR x.rolreplication OR x.rolinherit))
      AND r.rolconnlimit=2 AND p.rolconnlimit=1
      AND NOT EXISTS(SELECT FROM pg_auth_members WHERE
        member IN (r.oid,p.oid,g.oid) OR roleid IN (a.oid,g.oid)
        OR (member=a.oid AND roleid NOT IN (r.oid,p.oid)))
      AND (SELECT count(*) FROM pg_auth_members WHERE roleid IN (r.oid,p.oid))=2
      AND (SELECT count(DISTINCT roleid) FROM pg_auth_members WHERE roleid IN (r.oid,p.oid)
        AND member=a.oid AND grantor=g.oid AND admin_option AND NOT set_option AND NOT inherit_option)=2
      AND NOT EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
        WHERE n.nspname IN ('analytics_private','mcp_private') AND f.prosecdef
        AND has_function_privilege(r.oid,f.oid,'EXECUTE')) AS ok
    FROM pg_database d,pg_roles a,pg_roles g,pg_roles r,pg_roles p
    WHERE d.datname=current_database() AND a.oid::text=${admin.id} AND g.oid::text=${grantor.id}
      AND r.oid::text=${runtime.id} AND p.oid::text=${publisher.id}`
  if(result?.ok!==true||claim.expires<=Date.now())reject()
  return pin
}
