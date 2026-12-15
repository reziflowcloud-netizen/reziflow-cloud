# Verified LegalHub organization and private Micro plan

Read-only Dashboard verification2026-12-15. Organization `btgxrccchaawdnkvzbpo`
is named `reziflowcloud-netizen's`. Its single visible project is
`eojgsvgopngkmhhfdcbd`, region `eu-west-1`, Nano. This ref exactly matches the
protected approved CRM Direct hostname; no credentials/configuration are copied.
It is **not** Kitchen CRM organization `cgozihcpqhrhkabmnmqx` / project
`msowvrsjndryajnvpfrj`. The connected Supabase app sees only Kitchen and refuses
organization/cost calls for LegalHub. Dashboard billing, not that unrelated
inventory, is the authoritative account evidence here.

Billing shows **Free Plan / Current plan**, Pro from$25/month, first project
included and further projects from$10/month. The new-project page refuses another
Free project because the owner's cross-organization free-project limit is reached.
No project paused, transferred, deleted or created; no Upgrade/Pay submitted.

- [Exact organization upgrade page](https://supabase.com/dashboard/org/btgxrccchaawdnkvzbpo/billing?panel=subscriptionPlan&source=org_plan_badge)
- [Same-organization new-project page](https://supabase.com/dashboard/new/btgxrccchaawdnkvzbpo)
- [Review-only Micro plan](mcp-private-project-plan-20261215.json)

For the observed one CRM project plus proposed MCP Micro, the full-month budget
is **approximately$35/month before taxes and overages**: Pro25 + CRM compute10
+ MCP Micro10 - organization compute credit10. Compute is hourly ($0.01344/hour
per Nano/Micro on a paid plan), so the exact invoice depends on hours, partial
month and taxes. The formula is in the plan; this is not a fixed all-inclusive
quote or a live API quote token. Keep spend cap ON; compute is not capped by it.

The CRM Nano is NOT automatically resized on subscription upgrade; on a paid
organization it costs the same as Micro. A later Nano→Micro resize has downtime
and requires its own approved window. Do not mix it into billing or silently
change the running CRM instance. Vercel Pro is confirmed by the owner; reuse the
existing Vercel project/domain with no new plan/project purchase.

Proposed new project: `legalhub-mcp-private`, Micro/1GB, `eu-west-1`, database
`postgres`, supported GA17/18 verified at creation. New project ref/credentials
do not exist yet. Disable Data API exposure, keep the two private schemas out
of exposed schemas, use exact narrow runtime/publisher roles and enable/verify
SSL for the NEW empty private project before data/keys/grants are loaded. The
working CRM roles, TLS and environment are not part of this provisioning action.
No PITR/IPv4/custom domain/replica/log drain/branching add-ons. Included daily7-day
backups still need a rehearsal with key recovery and immutable pin verification.

Only after explicit cost/provisioning approval: re-read exact org/plan/quote,
upgrade that organization, create the specified Micro, verify its new physical
identity, apply the reviewed private-store bootstrap through the protected owner,
verify RLS/managed defaults/SSL, and rehearse synthetic restore/revocation. No real
CRM record copies. Global/organization MCP stays OFF until the separate named
pilot owner's consent and release gates. Password creation/secret entry must use
the owner's protected flow, never a repository file, visible CLI argument or chat.

Sources: [compute billing and Nano on paid plans](https://supabase.com/docs/guides/platform/manage-your-usage/compute),
[compute resize](https://supabase.com/docs/guides/platform/compute-and-disk),
[subscription pricing](https://supabase.com/pricing),
[spend-cap limits](https://supabase.com/docs/guides/platform/cost-control).
