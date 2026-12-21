# MCP private store and key recovery - December21

Owner authorized one legalhub-mcp-private Micro/eu-west-1 in LegalHub organization
btgxrccchaawdnkvzbpo, about $10 additional / $35 total monthly Supabase before
tax/overages. Dashboard confirms Pro, current billing December21-January21 and
spend cap ON. No other paid service or existing CRM compute change authorized.

## Actual provisioning status

The authenticated Supabase connector still sees only Kitchen CRM; get_organization
and get_cost for LegalHub refuse. No create_project call was sent to the wrong
organization. The correct Dashboard form is prepared with exact name, Micro,
Ireland/eu-west-1, standard Postgres, Data API OFF and automatic public-table RLS
ON. Live quote is +$10/month, hourly. No GitHub integration or paid add-on selected.

No project exists yet. The required new database password is an owner-only browser
step under browser credential-entry rules. The owner must securely generate/save
it and submit the prepared form. This is not a request for another cost approval.
Never paste passwords/connection strings in chat. After creation verify the project
ref, region, compute, physical cluster/database identity and new project's CA.
Correct-org connector access or a protected owner connection is needed to bootstrap.

## Authorized new-project-only bootstrap

Inspect the EMPTY new project before any DDL. Keep Data API disabled and private
schemas unexposed. Use separately protected owner to provision exact NOINHERIT,
NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS runtime and publisher
identities and CONNECT on this database only. Never copy a CRM owner URL here.
Apply scripts/security/mcp-private-store.sql with its explicit quoted identity
parameters in one owner-controlled transaction; verify exact schema/grants/RLS
FORCE, managed defaults and runtime capability guard. No real CRM records, OAuth
grants, pilot organizations or disclosures loaded. Integration remains OFF.
New-private-project SSL/trust verification and bootstrap are within this private
provisioning scope; CRM roles/SSL/environment/migrations need separate approval.

## Keys prepared outside Git

scripts/mcp-key-vault.ps1 prepares persistent RSA3072/RS256 JWK, cookie key and
32-byte artifact AEAD key using platform cryptography. Ciphertext only is written
under %LOCALAPPDATA%/LegalHubMcp/release-20261221, sealed by CurrentUser DPAPI with
purpose binding. Folder/files allow only current Windows SID and SYSTEM. CreateNew
prevents silent rotation; missing backup or partial recovery refuses regeneration.
No secret values are printed, passed as CLI arguments or written to Vercel/env/Git.
The script's VerifyOnly path checks ACL, encrypted backup, same-profile recovery,
sign/verify and wrong-purpose rejection. Actual create+repeat verification PASS;
existing key identifier remains unchanged. deployed=false and MCP_ENABLED=false.

IMPORTANT: the local encrypted backup depends on this Windows profile and is on
the same host. It is not disaster recovery against machine/profile loss. Before
pilot GO, an owner-approved external recovery vault/custodian must be exercised
without putting plaintext in chat, shell logs or the database backup. Vercel
Sensitive key installation belongs to a separately approved release operation.

## Backup and recovery proof

Pro includes daily physical backups retained7 days; do not enable paid PITR,
restore-to-new-project, log drains or another Micro. Verify the new project's
actual backup status/first restore point after it exists; inclusion alone is not
evidence of an already completed backup. Custom role passwords are not backed up.

tests/mcp-private-restore.mjs now runs an ACTUAL disposable PostgreSQL logical
backup and data-only restore into a fresh exact-reviewed schema. It proves two
synthetic release pins survive, audit survives, all organizations are disabled,
all grants revoked and artifacts purged BEFORE runtime use. Restricted runtime
cannot mutate releases or resurrect revoked grants; all private tables retain
ENABLE+FORCE RLS. PASS locally, and included in exact-head MCP CI. Tests refuse
cloud/default-port targets, never drop pre-existing databases and remove only
their newly created disposable fixtures. No vendor trial or historical audit.

This logical rehearsal does not certify Supabase physical restore. First new
project-only cloud rehearsal must keep global integration OFF, use synthetic
fixtures, retain the external immutable pin manifest, and restore into that same
empty authorized project after its backup exists. Review the recovery point;
re-provision custom credentials through owner, revoke ALL connections, purge
artifacts, rotate signing/cookie/AEAD keys and verify pins before fresh consent.
Old keys are archived for controlled evidence/decryption only, never reopened for
authorization. No production CRM backup/restore or second project is authorized.

References: [daily backup/role-password limits](https://supabase.com/docs/guides/platform/backups),
[compute pricing](https://supabase.com/docs/guides/platform/compute-and-disk).
