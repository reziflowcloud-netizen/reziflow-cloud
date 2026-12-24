# Issue57 / 8031920168 — final executable dependency pin

Independent review found that generated Prisma code imports `@prisma/client/runtime/library.js`, while the new operator source-pinning factory omitted that executable. The factory now resolves and hashes that actual file. A focused test proves both required presence and hash-mismatch refusal by changing only the expected envelope pin; the installed shared runtime is never edited.

The actual static require chain was inspected: client entry → generated default → generated index → runtime/library.js. The runtime file's static requires are Node built-ins only; no further external executable JavaScript was found. Resolving from the actual generated index matches the selected runtime file. The native query-engine library was already pinned. This is a targeted executable dependency correction, not whole-node_modules hashing.

Final exact-source fresh Windows → stdin → Node → real Prisma → strict-TLS PostgreSQL → sanitized receipt proof **PASS:15 scenarios,76.594s,12 logical driver requests**. Source/driver pins now total11, with the separate operator's self-pin making12. Ten focused unit tests passed, zero failed/skipped. All owned PostgreSQL, Node jobs and encrypted-byte TCP delay relay stopped.

The final proof retains actual legacy delayedP2024 before callback, corrected-budget delayed success, nativeP1011 wrongCA/hostname refusal, and timeout/crash/safe-stop/no-replay controls. No query or serving behavior changed in this last pin-only correction. The A3 executed-version proof and A4 latency proof remain separate and unchanged. The actual closed remote UNKNOWN/P2024 record is not reinterpreted, read or retried.

[Sanitized measurement, static require audit and final source hashes](issue57-8031920168-runtime-pin-proof.json). No real profiles, provider calls, role/grant/SSL change, deployment, expense, storage or Production operation occurred.
