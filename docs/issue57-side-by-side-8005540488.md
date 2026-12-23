# Issue57 — inactive side-by-side Runner preparation

Authority: coordinator8005540488, preparation only, following packet#73 at
`8be3532b5104e859d131edc5c6e6ae652c776c48`.

**PASS — installed inactive.** Exact Runner#71
`78fdc37c60e51c93bfcd63071b033481ff78b410` now has its own protected versioned
checkout beside the existing release. The active source remains
`7e6ba826f01cb962a8f490ce48d4f278645a1d9e`. No launcher or active installed-version
selection was changed. No application release was installed, built or started by
this component.

## Observed

- The independent local checkout is clean and detached at the exact selected
  source. No shared Git object alternates or hardlink-based clone was used.
  Local Git object integrity passed. The full manifest verifies932 tracked files,
  including all14 local-maintenance files and56 migration source files. This is
  source verification, not migration execution.
- The complete locked Prisma CLI closure contains six packages and194 files.
  All six existing cached archives matched the lockfile SHA512 integrity values;
  192 installed package files matched those archives byte for byte. The remaining
  two Windows engine files came from the existing reviewed cache and have pinned
  file hashes; actual CLI5.22.0 / Node24.14.0 startup was confirmed. No registry
  download, postinstall/build/migrate script or dependency update was run.
- Source and dependency manifests are stored with the inactive version as well
  as in protected local installation evidence. All1509 package filesystem entries
  passed closed ACL and non-reparse checks. Source files and194 dependency bytes
  were rechecked after startup. Private paths and technical fingerprints remain
  local.
- Eight isolated profile/startup cases passed: no profile, reader-v1, v2
  runtime-reader and v2 split-outbox, each through Windows PowerShell and
  PowerShell7. Actual persisted JSON was parsed; both interpreters also refused
  the string-valued v2 version. Only offline `Status -Synthetic` was run, using
  fresh artificial settings, empty synthetic environment files and nonexecutable
  database-tool placeholders. Every result was NO_HISTORY / current database
  UNKNOWN. Database connections and lifecycle commands were zero.
- Fifteen before/after hashes of the existing shortcut, four active wrappers,
  package launchers and technical selection/install records matched. The active
  source stayed unchanged. Existing profiles, environment payloads and sealed
  record contents were neither read nor written. Their payload bytes were not
  audited, as excluded by the authorized scope.

Accepted#71 CI12/12 and PostgreSQL transition/compatibility evidence were reused;
no database rehearsal or vendor test was repeated for this installation.

## Unknown and pending

Offline startup does not establish Production target/identity, actual policy or
privilege compatibility, deployed CRM input, TLS/Pooler readiness, backup capacity,
or a fresh valid plan. No operational credential/profile was attached to the
candidate. Full application dependencies and generated application client were
not installed: this is the locked CLI closure required by the Runner, not an
application deployment.

Any future activation needs a separate concrete approval naming this exact source
and a fresh protected target/profile. Any future database window must retain the
separate Preflight review and Apply reference/phrase, exact creator proof and
transactional policy windows described in#73. Old plans are not transferred or
re-authorized by installing the candidate. No automatic progression follows this
preparation.

## Recovery state

No selection rollback is needed because no selection changed. The previous
release and launch selection remain available unchanged. This is workstation
selection preservation, not a claim that the previous source/profile would be
safe after a future schema/role transition. No rollback, role widening or old-plan
replay was performed.

There were no Production connections or lifecycle commands, old secret reads or
decryption, migrations, role/grant changes, SSL changes, deployments, merges,
provider/storage operations, Stripe calls, paid services or MCP activation.

The associated sanitized evidence records counts/statuses/public SHAs only.
Detailed source/dependency manifests, ACL evidence and technical rollback hashes
remain in the protected local installation record.
