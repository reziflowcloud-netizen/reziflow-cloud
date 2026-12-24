# Issue57 / 8031920168 — offline acquisition qualification

The actual authorized private-runtime request was reported by the parent as UNKNOWN/P2024. Its record and executed sources were frozen before this repair. That request had no callback telemetry: this report does not retrospectively assert whether its callback or metadata SQL ran. No live request, protected profile, old intent or result was read, reopened or retried by this work.

## Controlled actual-driver result

Fresh artificial strict-TLS PostgreSQL, fake NOINHERIT roles and the complete Windows wrapper → stdin → Node → real Prisma → sanitized receipt path passed **15 scenarios in73.469s**, with12 confirmed logical driver requests. The owned raw TCP relay delays initial forwarding by1,500ms. It never terminates TLS, substitutes certificates, inspects/logs encrypted bytes or leaves loopback.

- Legacy synthetic-only pool_timeout1s / maxWait1000ms produced genuine **P2024 / POOL_ACQUISITION_TIMEOUT**, before the transaction callback: callback0, custom in-transaction statements0, metadata queries0.
- The same role, database and TLS certificate through the same delay passed with **pool_timeout5s / maxWait5000ms**, connect_timeout3s. Actual current/session identity, READ ONLY, backend TLS and physical target matched; callback1 and both metadata queries completed.
- The independent synthetic statement-timeout case producedP2010/57014 inside the callback, with one issued but uncompleted test query. It is distinguishable from acquisition failure. Crash without a final safe receipt still remains UNKNOWN rather than inventing callback counts.

These are application callback/method counters, not a database-global SQL or TCP-handshake counter. They establish the controlled synthetic mechanism only, not the actual remote cause. Current role LOGIN, actual TLS/target and fleet eligibility cannot be inferred fromP2024.

## Narrow correction

The operator client keeps pool size1, connect_timeout3s, transaction timeout5s, statement timeout3s and outer Node bound20s. Only pool acquisition wait is corrected to5s. An explicit transaction-budget adapter preserves the accepted80 inspection module unchanged; its READ ONLY/session checks are still executed. The legacy1s setting exists only as a fresh-marker/loopback synthetic negative and is rejected in approved mode, including any supplied fault selector. No serving application policy, grant, route, CA file or default-OFF control is relaxed.

Actual full-path tests also retain CA representations, reserved-character credentials, native wrong-CA/hostname refusal, missing/empty profiles, source/payload pins, safe target stop and no replay. Nine focused unit tests passed. All owned PostgreSQL, Node jobs and TCP relay processes stopped. The previous A3 source proof remains separate and unchanged.

[Sanitized measurement and exact source pins](issue57-8031920168-latency-proof.json). No external requalification is claimed. The currently closed authorization record is not reset by this corrected code; any future operation must follow its separately defined reviewed qualification scope and remaining profile/capacity gates.
