# Issue57 — JSON profile compatibility repair

Follow-up to Runner candidate `1b165cf` on integration #67. The earlier complete
role/policy receipts remain unchanged at their original source and scope; they
did not exercise a profile read back from serialized configuration. This repair
closes that real configuration gap before any installation or live operation.

PowerShell's `ConvertFrom-Json` returns the JSON integer version as `System.Int64`
on the tested runtime. The original v2 checker required `System.Int32`, so a real
persisted profile was refused while the literal test object passed. V2 now
accepts **only Int32 or Int64 integer value 2**. Strings, floating-point values,
booleans, null and other integers remain refused; there is no general cast.

The reader-only v1 checker is byte-identical to accepted #58 (Git blob
`f941dbc735e16715fb608a44f8b70ad63b24aa74`). Its invocation uses a minimal adapter:
only Int64 integer value 1 is normalized to Int32 on a copy. Every original
property is preserved, so unknown fields still refuse. The original configured
profile is not changed. Strings, doubles and booleans are never converted.

Both tests now persist a newly generated **synthetic** configuration outside the
repository, with an empty environment file, and load it through the real
`Read-MaintenanceConfig` path. Raw JSON test values preserve their intended
scalar types. No installed, owner-held or Production profile is read or written.
The tests exercise actual PostgreSQL `Get-StructureProof` invocation, v2
pre/post stages, reader-only positive/restore checks, strict wrong-type refusal,
unknown-field preservation, forbidden-role refusal and original-profile
nonmutation. No policy, role SQL, source migration, capability matrix or grant
was changed by the repair.

**Local PostgreSQL18.6:** v2 **65/65 PASS** and reader-only v1 **30/30 PASS**,
with both owned fixtures cleaned. Final current source hashes and per-v2-check
results are in the [new repair evidence](evidence/issue57-runner-json-profile-repair-20261223.json).
This receipt is separate from the immutable earlier role receipt. Per-run results and exact
current file hashes are recorded there. Earlier reader-test byte-preservation
claims describe the initial candidate; the frozen v1 checker still has that
exact blob, while its regression test is now extended with actual JSON cases.
The final exact-head CI must run the complete ten-job Runner matrix, including
all final v2 JSON checks and reader-only JSON/restore positives. Pre-fix green
CI is not JSON-profile proof for this repair.

No installation, protected record, sealed plan, Production access, grant,
migration, deployment, SSL or cost change was performed. The staged migration/
role/profile/worker gates in the original v2 report remain unchanged.
