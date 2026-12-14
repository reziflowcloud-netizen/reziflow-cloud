# LegalHub — notification release, filter completion and Analytics MVP

Дата: 14 декабря 2026. Выпущенный main: `1f0582d68b26b79753fcd56450b341fb36361889`.

## Уведомления: PR #31 выпущен

- Разрешённый exact HEAD `116a878479b3f0c28b1d2cab267d99acf6d65472` проверен перед merge; main тогда оставался `57549f8b32a09cdcb2c7d66a3a480f9706eb5599`.
- [PR #31](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/31) merged. Merge commit: `1f0582d68b26b79753fcd56450b341fb36361889`.
- Exact-HEAD CI: [75/75 notifications](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49339778036), [release/ACL/structure/locks](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49339778056) — PASS, без обхода gates.
- Vercel автоматически выпустил `dpl_DCSJhJSQpfJkRYn7eqhy2SjsZrbT`, **READY**, commit совпадает с merge, домены `legalhubcrm.com` и `app.legalhubcrm.com` назначены.
- До merge существовал READY deployment `dpl_2fcPkLe14feaa5tihoC4wS6P74id` предыдущего main, отмеченный `isRollbackCandidate=true`. Фильтр rollbackCandidate отдельным API был недоступен (403); обычная история deployment подтверждала кандидат. CLI отсутствовал. Rollback не выполнялся и не разрешён автоматически.
- В diff отсутствуют schema/migrations. Production build logs показывают Prisma generate/Next build и успешное завершение, без `prisma migrate deploy`/maintenance invocation.
- До и после выпуска: `/` и `/login` — 200; `/api/notifications` и `/api/notifications/preferences` без сессии — 401. В доступном окне Vercel runtime errors не найдено. Это публичный read-only health smoke; записи и персональные уведомления реальных пользователей не просматривались/не изменялись. Полная физическая Web Push-проверка не заявляется.
- Baseline non-UTC push-delivery findings **остаются в backlog**, не исправлены этим выпуском. [Границы QA](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/116a878479b3f0c28b1d2cab267d99acf6d65472/docs/notification-pagination-qa.md).

## Фильтры: PR #32 исправлен, не выпущен

- [Draft PR #32](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/32), exact HEAD `7455a491dc31f3d0f0d339d7adc7f6367d80fc8e`.
- Интегрирован выпущенный notification main. Conflict в `vercel.json` разрешён сохранением обеих branch deployment exclusions; код уведомлений сохранён.
- Первоначальная регрессия подтверждена: массивы browser snapshot не принимались parser и отсутствовал employeeId. Parser теперь принимает старые строки и новые массивы; пустой выбор не ограничивает. До 100 уникальных непустых значений, до 2000 символов в значении и 8000 на категорию, canonical positive int32 для responsible. Body/snapshot caps и 1000-record limit сохранены.
- Все пять фильтров повторно проверяются с employeeId внутри scoped транзакции после locks/version checks. Не происходит повторного поиска новых matching IDs. OR внутри, AND между категориями, User access ownership и Employee business responsibility сохраняются отдельно.
- Реальная PostgreSQL suite: 7/7 PASS — оба действия, empty/legacy, stale versions, responsible predicate, исключения, foreign/restricted scope, invalid/oversized input, отсутствие частичных history/notification/record changes.
- Реальный browser → HTTP → PostgreSQL: **53 найденных → выбрать все → исключить одного → подтвердить 52**, для смены статуса и назначения Employee. Request snapshot содержит пять массивов; исключённая запись не меняется. Матрица RU/UA/PL × Light/Dark/Slate × 6 ширин также 54/54 PASS.
- [Exact-HEAD CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49349695454): все три jobs PASS, включая реальные bulk/browser steps. Новый HEAD остаётся Draft и **не разрешён к выпуску**.
- [QA и harness](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/7455a491dc31f3d0f0d339d7adc7f6367d80fc8e/docs/lead-multiselect-qa.md).

## SSL и исторический аудит

SSL Enforcement ранее непосредственно прочитан как **OFF** в правильном проекте; настройка не менялась. [Конкретная матрица SSL readiness](security-preparation-20261214.md) охватывает Vercel Node24 / Prisma5.22 Rust engine, реальные защищённые URL/CA, Pooler и обе TLS legs, Direct/libpq и scheduler/прочие клиенты.

**К включению пока не готово:** версии и исходный runtime code проверены, фактические runtime TLS options/trust chain и негативные проверки сертификата не подтверждены. Нужны Linux Prisma5.22 TLS-тесты, проверка защищённых параметров и Pooler topology, затем отдельно разрешённое окно изменения. Изменение environment/deployment ради TLS, Production probe сверх аудита, включение Enforcement или rollback требуют отдельного разрешения. Ничего из этого не выполнено.

Локальный DNS перед новой попыткой вернул A/AAAA. CloudflareWARP service Running, но WARP **Disconnected / Manual Disconnection**. Состояние не менялось. Одна новая разрешённая psql-попытка по прежним защищённым Direct параметрам, verify-full и ограниченным timeout закончилась DNS_UNAVAILABLE / exit2 **до SQL**. Различие между Resolve-DnsName и libpq осталось неразрешённым; endpoint/IP/TLS не подменялись. Повторных подключений не было.

Все агрегаты Lead/Client/Case (cross-tenant assignedToId/employeeId, User↔Employee mismatch, missing/dangling/inactive/unlinked категории) **неизвестны**, а не нулевые. Никаких клиентских идентификаторов или персональных данных не извлекалось. Следующая попытка требует нового разрешения после проверки доступности.

## Разделение ролей PostgreSQL

Подготовлена [конкретная кандидатная матрица](security-preparation-20261214.md): CONNECT/USAGE, DML для текущих application tables, SELECT/INSERT для трёх append-only history tables, USAGE последовательностей, отсутствие доступа к migration metadata/DDL/администрированию и новым таблицам по умолчанию. Это консервативный кандидат, не сертифицированный окончательный minimum privilege. [По каждой из 52 таблиц](runtime-grant-matrix.md) приведены фактически найденные model operations и кандидатные DML grants; raw/nested/dynamic paths явно оставлены для проверки.

На disposable PostgreSQL18.6 временная ограниченная login-role прошла настоящий CRUD/row-lock/history/sequence тест; CREATE/ALTER/TRUNCATE/SET ROLE/миграционные таблицы и history UPDATE отклонены SQLSTATE42501. `ROLE_MATRIX_PASS application_tables=52`, 0 failed/skipped. Mandatory `restricted-role-qa.yml` повторяет это на PG17.12. Production roles/grants/credentials и Maintenance Runner не менялись.

Перед внедрением нужны полный endpoint/column/operation inventory, broader route tests с ограниченной ролью, PUBLIC/default ACL/managed schema review и отдельно reviewed решение для текущих Maintenance Runner role/sequence assumptions. DB role сама по себе не даёт tenant isolation: существующие API predicates обязательны.

## Analytics MVP

- [Draft PR #34](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/34), exact HEAD `6809ce62443d92112eee08d161727197498b9073`, от выпущенного main.
- Внутренний service `catalog/query`, строгий запрос ровно `{month, metric}`: один закрытый календарный месяц за последние 12, timezone Europe/Warsaw/DST. Tenant задаётся только trusted authenticated principal; текущие unrestricted owner/admin, membership/session/organization state проверяются перед каждым чтением, в том числе cache hit.
- Метрики: количество Leads; безопасные source/status distributions; Lead→Client conversion; новые Clients; активные Cases по существующей CRM status policy; document readiness; open/overdue Tasks.
- Conversion знаменатель: eligible Leads, созданные в месяце; числитель — из них с same-tenant Client и convertedAt ≤ release asOf. Это created-cohort ratio, включая последующие конверсии до asOf. Остальные current-state метрики того же cohort фиксируются при первом release; исторические workflow snapshots не реконструируются.
- Параметризованные SQL и scoped parent joins; read-only repeatable-read CRM transaction, statement/transaction/pool-wait bounds; output projection и 32 KiB cap. Ни PII, ни customer text/documents/messages, ни staff rankings/finance в ответах нет.
- Минимальная скрытая atomic cell=5; при маленькой группе подавляется вся metric family, включая complements. Состояния `zero`, `unavailable`, `suppressed` различаются. Все sibling metrics сохраняются вместе в одном неизменном monthly release в отдельной приватной БД. Shared budgets 30/user/min и 120/org/min; bounded serialized admission; no process-local cache fallback/recomputation.
- Ledger provisioning существует только в guarded synthetic tests. Production storage/credentials не создавались. Не реализованы публичный API/MCP endpoint, OAuth/provider connections, AI-чат/интерфейс аналитика или API-key settings.
- Локально 11/11 PostgreSQL + существующие list tests PASS; TypeScript/build PASS. Mandatory analytics CI проверяет 2 tenants, значения/знаменатели, downgrade/session revocation, schema rejection, чужие joins, privacy/complements, durable reuse между instances, quotas/concurrency и DST в UTC/Warsaw/New York. CRM SQL instrumentation подтверждает отсутствие CRM writes.
- CI текущего HEAD **PASS**: [Analytics PostgreSQL/privacy](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49351929394) и [release/ACL/structure/locks](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49351929505) — все jobs success.
- [Реализация/определения](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/6809ce62443d92112eee08d161727197498b9073/docs/analytics-mvp.md), [полный искусственный ответ](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/6809ce62443d92112eee08d161727197498b9073/docs/analytics-mvp-synthetic-response.json).

Искусственный пример для ноября 2026: 20 Leads; источники manual=10 / website=10; конверсия 5/20=25%; новых Clients=10; active Cases=10, ready=5/10=50%; Tasks open=10 / overdue=5. Это исключительно fixtures, не данные CRM.

## Реальные блокеры и границы

1. Исторический аудит — libpq DNS availability; одна новая попытка использована. WARP, DNS, endpoint и TLS оставлены неизменными.
2. SSL — непроверенные runtime trust/URL/Pooler детали и отсутствующее разрешение на их изменение/Enforcement. Роли — кандидатный профиль требует дальнейшего сужения и operational review.
3. Перед публичным Analytics/MCP нужны отдельно provisioned private ledger/roles, independent privacy/security/GDPR/contract review, OAuth/consent/revocation и authorization полного пути. Это не formal differential privacy и не заявление об анонимизации; cross-family/month side information и version changes требуют проверки.
4. Baseline non-UTC push delivery и ранее выявленная stale hardening static assertion не объявлены исправленными. RESTORED_DATA_MISMATCH остаётся отложенной задачей, новый Production backup не создавался.

Кроме явно разрешённого merge/deployment PR #31 Production не менялся. PR #30 не выпускался; #32/#33/#34 остаются Draft. Supabase/Vercel settings, Meta/Stripe/RAM/SL, WARP и Maintenance Runner не менялись. PROJECT_STATE.md, HANDOFF.md и PR #33 обновлены.
