# LegalHub CRM — единый итог рабочего цикла, 14 декабря 2026

## Выпуск PR32 — завершён

[PR32](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/32) выпущен
строго с разрешённым HEAD `7455a491dc31f3d0f0d339d7adc7f6367d80fc8e`.
Перед merge сверены HEAD, main `1f0582d68b26b79753fcd56450b341fb36361889`,
отсутствие schema/migration/package changes, mergeability и реальные release
gates. [CI49349695454](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49349695454)
зелёный, все3 jobs; bulk/browser steps действительно выполнялись.

Merge с expected_head_sha создал main
`3bfbb18f0af614d6849667308f046679eb95000e`. Обычный автоматический Vercel
Production deployment `dpl_2z3FRyin6yW54padMoiDgmMhnxAN` — READY, source git,
target production, meta SHA совпадает. legalhubcrm.com и app.legalhubcrm.com
назначены ему. Build logs подтверждают prisma generate + next build, без
миграционного шага. Повторная сверка origin/main подтверждает тот же SHA.

Rollback target зафиксирован: предыдущий READY
`dpl_DCSJhJSQpfJkRYn7eqhy2SjsZrbT`, main1f0582d, isRollbackCandidate=true.
Rollback не выполнялся. Public read-only health: `/`200, `/login`200,
`/api/leads`307→login без сессии; runtime errors за проверенные15 минут — нет.
Это публичный smoke, не новая операция записи/авторизованный CRM сценарий.

Сохранены исправления parser/employeeId hydration/transactional bulk.
Предыдущая реальная browser-проверка53 найденных→выбор всех→исключение1→52
изменения для статуса и назначения, PostgreSQL7/7 и54 сочетания ширины/языка/
темы входят в релизное доказательство. PR31 остаётся выпущенным ранее; PR30 не выпущен.

## Analytics MVP — обновлённый Draft PR34

[PR34](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/34), exact HEAD
`9b21bdf50270530dd98ec911abfff2bfbde4c2d6`, включает выпущенный main после32.
[Analytics CI49394110348](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49394110348)
и [release gates49394110017](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49394110017)
успешны. В raw logs Analytics подтверждены8/8 тестов, включая новые сценарии.

- Безопасные фиксированные источники включают facebook_lead_ads,
  instagram_lead_ads, meta_lead_ads_unknown; произвольные подписи остаются other.
- Исходные9 показателей относятся к записям, созданным за выбранный закрытый
  месяц Warsaw. Четыре current_* показателя отражают весь допустимый объём дел/
  задач на asOf выпуска, включая записи других месяцев. Это frozen inventory,
  а не исторический снимок организации за выбранный месяц или live dashboard.
- Все12 месячных когорт и общий объём вычисляются за один READ ONLY snapshot и
  сохраняются одним immutable organization bundle. Проверяются атомы month×state
  и остаток outside-window: малый атом скрывает всю связанную семью и current_*.
  Это закрывает конкретный путь current−сумма месяцев. Нельзя автоматически
  обновить bundle, добавить новую эпоху или пересчитать старый v1 выпуск:
  PRIVACY_REVIEW_REQUIRED / RELEASE_PERIOD_UNAVAILABLE вместо нового раскрытия.
- k=5 сохранён. Для малой организации0 однородных Leads→zero;1/4→suppressed;
  5 однородных→value5;5 распределённых между источниками→suppressed;10 как5+5→value10.
  Полезность для малых организаций ограничена; ослабления защиты нет. Cross-family
  side information/новые метрики/версии требуют независимого privacy review.
- Tenant predicates, текущие owner/admin/session/org checks, bounded SQL,
  отсутствие CRM writes, отдельный durable private ledger и общие quotas сохранены.
  Никакого public Analytics endpoint или Production storage не создано.

[Определения и privacy review](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/9b21bdf50270530dd98ec911abfff2bfbde4c2d6/docs/analytics-mvp.md).

## MCP/OAuth — зависимый Draft PR35

[PR35](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/35), exact HEAD
`cf127674f6c1da23f1d52fa4ed51f4bb80ee89e5`, base codex/analytics-mvp-20261214.
[CI49398919295](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49398919295)
PASS: TypeScript, Analytics8/8, MCP6/6 и полный disabled build. Raw job152043003490
проверен: новые authorization/revocation/concurrency tests реально выполнялись.

Реализованы официальный SDK Streamable HTTP, analytics_catalog/analytics_summary,
строгие Zod input/output schemas, OAuth authorization-code/PKCE S256 через
oidc-provider, protected-resource/OIDC metadata, issuer/resource/audience binding,
preregistered exact clients, consent и одноразовый CSRF. Разрешение связано с
конкретными User/Organization/client/session; полномочия проверяются при каждом
HTTP/tool call и после вычисления отчёта. Есть refresh rotation/replay protection,
revocation, organization disable, shared rate limits, atomic token consumption,
AES256-GCM private artifact storage и журнал без токенов/тел запросов/PII.

Глобальный и организационный переключатели default OFF. Минимальный раздел CRM
позволяет видеть/отзывать личные подключения и отключать организацию; RU/UK/PL.
Никакого AI-чата, API-key settings или вызовов моделей из CRM. Draft executable
допускает только явные loopback QA databases; сервер по умолчанию не запускается.
Схемы ledger/grants создавались только в синтетической отдельной локальной БД и CI.

E2E: два искусственных tenant, настоящий OAuth HTTP/SDK путь от валидной CRM-сессии
через consent/code/token до tools и revoke; неверные PKCE/client/callback/resource,
foreign audience, просроченные/отозванные токены, смена роли/sessionVersion,
приостановка/отключение org, запрос чужого tenant, Origin/CSRF, parallel tool calls,
конкурентное погашение code и quotas, отзыв до token exchange, отключение/re-enable.
Это protocol clients, не фактические приложения ChatGPT/Claude. Password-login UI
не объявляется покрытым этой suite; используется настоящий формат/проверка CRM JWT.

## Первое синтетическое подключение ChatGPT и Claude

[Конкретный план и официальные источники](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/cf127674f6c1da23f1d52fa4ed51f4bb80ee89e5/docs/legalhub-mcp.md)
подготовлены. OpenAI/Anthropic/MCP требования проверены до реализации:
discovery/401, S256, resource/audience, issuer response, точные callbacks и
вариант preregistered clients. DCR/CIMD, Claude Code и публикация в каталогах не
объявляются реализованными; для web ChatGPT/Claude предусмотрены отдельные clients.

Локальный протокол готов к review. Для реального первого vendor trial нужны
отдельно разрешённый временный HTTPS synthetic host/reverse proxy, same-origin CRM
login/consent, точные client registrations из текущих интерфейсов, защищённые ключи
и private storage/retention/backup review. План содержит OrgA10/OrgB5, вызовы tools,
проверки isolation/revoke и teardown. Tunnel/public Production MCP не запускался;
клиентские данные и токены провайдерам не передавались. Платные сервисы не создавались.

## SSL readiness и разделение ролей

[Подробная матрица/порядок включения](security-preparation-20261214.md),
[фиксированный профиль52 таблиц](runtime-grant-matrix.md).

Prisma5.22 Rust TLS synthetic tests проходят на Windows/PostgreSQL18.6 и Linux/
PostgreSQL17.12: правильный CA принят; wrong CA, hostname mismatch и отсутствие
TLS отвергнуты; reconnect/transactions/concurrency PASS. [Первый Linux TLS CI](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49398411894)
зелёный. Production trust/URL/client/pooler inventory остаётся неполной, поэтому
Enforcement включать нельзя. Настройка, Vercel environment и Production clients не менялись.

Ограниченный настоящий PostgreSQL login проверен на core handlers, raw SQL,
sequences/RETURNING, history, notifications, Lead/Case bulk до1000 из12000,
конкурентном подтверждении и отказах. Outer3/3 и nested7/7 локально;
[CI первой расширенной матрицы](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49398411780)
PASS. Последний дополнительный regression воспроизводит Client DELETE conflict
с SI-only history и частичное удаление дочерней Payment до отказа. Последние
проверки этой версии находятся в [checks PR33](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/33/checks).

Переключение ролей заблокировано до отдельного решения истории/atomic deletion,
проверки остальных auth/import/export/scheduler/sequence-admin путей и совместимого
обновления Maintenance Runner. Runner guard сейчас ожидает прежнюю role identity;
его нельзя обходить. Production roles/grants/Runner не менялись.

## Исторический аудит

После ручного подключения WARP владельцем и его явного подтверждения prechecks
DNS/TCP прошли. Выполнена ровно одна разрешённая read-only попытка по неизменённому
защищённому Direct профилю/CA/verify-full с identity/TLS/read-only gates и timeout.
Аудит PASS; подробные обезличенные количества в [таблице](security-preparation-20261214.md#historical-aggregate-audit--pass-one-authorized-attempt).

Всего Lead1379, Client330, Case329. Cross-tenant/dangling User/Employee links и
inactive Employee:0. Missing owner:518/295/278; missing Employee:522/N/A/258;
Employee без User link:7/N/A/21; корректные same-tenant пары, отличные от assignedToId:
0/N/A/2. Категории пересекаются; отсутствие назначения/связи и2 различия не являются
автоматическим нарушением. Никаких идентификаторов, персональных строк или исправлений.

## Реальные блокеры и сохранённый backlog

1. Реальный vendor trial: ещё нет разрешённого synthetic HTTPS host и точной
   регистрации clients; hosted private-store/retention/key review не завершён.
2. Реальные tenants/public release Analytics/MCP: независимый privacy/security
   review, изолированные narrow roles и отдельное разрешение хранения/релиза.
3. SSL Enforcement: неполный существующий client/pooler compatibility inventory.
4. Role cutover: история/неатомарный Client DELETE и Maintenance Runner identity
   compatibility; остальная coverage/ACL inventory указана выше. Права не расширялись.
5. Не изменены остальные backlog, включая non-UTC push-delivery baseline и
   RESTORED_DATA_MISMATCH. PR30 не выпускался. Security findings не исправлялись
   в Production и исторические записи не менялись.

PROJECT_STATE.md, HANDOFF.md, архитектура и документация Draft PR33 обновлены.
Кроме разрешённого PR32 и ограниченного audit других Production изменений нет.
