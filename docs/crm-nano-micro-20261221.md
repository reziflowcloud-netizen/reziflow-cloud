# CRM Nano to Micro - reviewed plan, not executed

Actual read-only Dashboard onDecember21: LegalHub organization
btgxrccchaawdnkvzbpo is Pro; CRM project eojgsvgopngkmhhfdcbd remains Nano in
eu-west-1. Infrastructure shows BOTH Nano and Micro at $0.01344/hour. Micro
raises memory from up to0.5GB to1GB without increasing the compute rate. The
organization's total remains about $35/month with the separate MCP Micro,
subject to actual hours/tax/overages. Pro does not auto-resize existing Nano.

[Exact CRM Infrastructure page](https://supabase.com/dashboard/project/eojgsvgopngkmhhfdcbd/settings/infrastructure).
No selection, save, resize, disk/IOPS/throughput or connection-limit change made.
No replica, IPv4, PITR, new project, database-version upgrade or credential change.

## Separate future window

1. Owner approves this project's Nano-to-Micro COMPUTE change only, with the live
   unchanged hourly quote; recheck ref/region/plan/current instance first.
2. Record current compute, pooling/client settings, health baseline and responsible
   operator. Check provider maintenance/status. Require a verified recent recovery
   point and reviewed restore procedure. Since Pro began today, do not assume a
   first daily backup already exists. Any manual CRM backup needs its own explicit
   authorized protected operation; no CRM data copied in this preparation.
3. Use a maintenance window avoiding migrations, roles, SSL/client changes and the
   first MCP pilot. Pause/drain scheduled writers through the separately approved
   existing mechanism; do not silently reconfigure QStash/Runner here. Announce a
   short interruption. Supabase says usually under2 minutes but it can take longer;
   reserve15 minutes plus operator recovery time, not an uptime guarantee.
4. On the exact page select Micro only, verify $0.01344/hour, retain region/disk/
   database version/storage/IOPS/throughput and submit the separately approved
   operation. Stop if checkout introduces additional services or another rate.
5. After ACTIVE_HEALTHY verify cold/warm Direct/Pooler reconnect, strict TLS,
   transactions and connection utilization. Recheck /login200, authenticated
   navigation/login, tenant lists, approved synthetic write/rollback and normal
   notification processing. Inspect safe error counts/backlog at5/15/30 minutes.
   Pool sizes stay as recorded until separate load evidence supports changes.
6. On timeout/error stop further releases and classify instance readiness/DNS/
   connection pool/client errors. Do not retry resize blindly, weaken TLS, reset
   passwords or restore the database automatically. Nano may not be selectable on
   a paid organization: do not promise a Nano rollback. Restore availability on
   Micro through the provider/operator; database restore is a separate approved
   last-resort data operation, never a routine compute rollback.

This operation is independent of #37's priority framework release. Choose one
window at a time; it does not authorize migration, roles, SSL Enforcement or MCP.

Sources: [paid Nano equals Micro; downtime](https://supabase.com/docs/guides/platform/compute-and-disk),
[compute billing](https://supabase.com/docs/guides/platform/manage-your-usage/compute).
