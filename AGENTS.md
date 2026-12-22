# LegalHub CRM engineering

Deliver a reliable multi-company CRM for legal and immigration teams in Poland.
Preserve existing behavior and the approved mobile shell, desktop layout, themes
and RU/UA/PL translations. Make targeted changes with evidence of need.

## Start and resume
- Read applicable nested instructions. Marketing stays in legalhub-os/ under
  its own AGENTS.md. These engineering rules give marketing no wider access.
- Read PROJECT_STATE.md and HANDOFF.md, then the current task's dated report.
  Distinguish historical notes, unreleased PRs and live state. Check origin/main,
  actual PR base/head/diff and CI, Vercel production alias and deployed SHA.
  Confirm the correct Supabase organization/project before any DB work.
  Never infer a live change from a plan, screenshot of a form or green CI.
- Start from current main or the specified dependency. On interruption inspect
  worktrees, uncommitted changes, remote heads, running jobs and receipts.
  Resume at the first unverified step. Never replay a payment, migration,
  publication, deletion or provider call just because a reply was lost.

## Coordinate and implement
- The main coordinator owns delivery. Group related work into verifiable
  milestones, parallelize independent tasks, pass these rules, scope and
  acceptance criteria to each executor. Preserve unrelated work and review
  combined changes. Resolve routine technical choices and fix regressions
  autonomously in isolated environments. Continue independent work if blocked.
- Use current explicit owner permissions. Request only missing access, material
  business decisions, new costs, production or irreversible actions outside
  that scope. A draft, approval template or prior run is not authorization.
  Never expose secrets, client records, tokens, private dumps or raw logs.
- Keep organizationId and access checks on every path including nested reads,
  writes, bulk, jobs, files and integrations. assignedToId controls User access,
  employeeId is Employee responsibility. Preserve explicit mapping, opt-ins,
  protected file delivery, CSRF, TLS and least privilege.
- Own ChatGPT/Claude accounts via MCP to read-only Analytics only. Default OFF.
  Preserve consent, revocation, separate private store, pinned dated aggregates,
  k=5 and joint suppression. No customer data transfer or refresh by default.

## Verify and finish
- Use isolated synthetic tenants and disposable DBs. Check target first. Reuse
  relevant .github/workflows and tests. Verify success and refusal across roles
  and tenants. For affected UI check rendered data, final route and layout on
  mobile and desktop. Cover changed lead/client/case flows, retries, notifications,
  integrations and performance with representative fixtures. Mock external effects.
- Builds never migrate. Follow the current release runbook for scoped releases.
  Preserve Runner identity, lock, backup, restore, drift and sealed-plan guards.
  Check rollback compatibility, worker readiness and recovery before cutover.
  Keep CRM production, real data and paid provisioning within explicit approval.
- Done means implemented, reviewed against acceptance criteria and verified at
  the reported SHA. Separate candidate, deployed and pilot results. Report
  evidence links, skips, failed or unverified checks, changes, owners of real
  blockers and next action. Update the relevant handoff once when state changes.
  Reuse valid evidence and rerun affected checks after changes.
