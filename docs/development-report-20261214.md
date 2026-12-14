# LegalHub — итоговый отчёт, 14 декабря 2026

Общий исходный `main`: `57549f8b32a09cdcb2c7d66a3a480f9706eb5599`.
Все изменения подготовлены для review; merge, deployment, Production migrations, APPLY/PREFLIGHT и изменения рабочих интеграций не выполнялись. PR #30 не изменялся и не выпускался.

## Фильтры

- [Draft PR #32](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/32).
- Exact HEAD: `de2b99dc3058b016e6c3725bc9c8e1e67370496a`.
- Пять множественных фильтров; OR внутри, AND между ними. Плитки/чекбоксы синхронизированы; счётчик выбора и сброс; старые одиночные URL и повторяющиеся query keys; таблица/борд, карточка/возврат; причины и отсутствие причины; существующие даты сохранены.
- Ответственный фильтруется по Employee поверх разрешённого набора. User-владение доступа, tenant scope и restricted scope сохраняются. Безопасный bulk snapshot и лимит 1000 не изменены.
- Локально: 36/36 профильных тестов; TypeScript/build PASS. Chromium + синтетическая PostgreSQL 18.6: 54/54 сочетания RU/UA/PL, Light/Dark/Slate, 769/1024/1440/390/414/430, реальные взаимодействия и restricted UI/API; runtime errors/5xx/page overflow — 0.
- CI exact HEAD **PASS**: [run 49343353095](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49343353095), все три jobs — release-checks, ACL, structure/lock — success. В release-checks реально выполнены новые model tests и browser matrix **54/54**; checkout SHA и строки выполнения проверены по raw log. Существующие PostgreSQL security/bulk/concurrency gates также сохранены и прошли.
- Скриншоты: [desktop/dark/PL](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/de2b99dc3058b016e6c3725bc9c8e1e67370496a/docs/qa/lead-multiselect/desktop-dark-pl.png), [mobile/light/PL](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/de2b99dc3058b016e6c3725bc9c8e1e67370496a/docs/qa/lead-multiselect/mobile-light-pl.png).
- [Подробности QA и воспроизводимый browser harness](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/de2b99dc3058b016e6c3725bc9c8e1e67370496a/docs/lead-multiselect-qa.md).

## Уведомления

- [Draft PR #31](https://github.com/reziflowcloud-netizen/reziflow-cloud/pull/31).
- Exact HEAD: `116a878479b3f0c28b1d2cab267d99acf6d65472`.
- A: transaction mock поддерживает scoped User lock через `$queryRawUnsafe`, Serializable и проверки чужой подписки/лимита устройств. Рабочая логика Web Push не менялась.
- B: пагинация сравнивает timestamps в PostgreSQL через scoped cursor subquery; tenant/user scope, visibility и timestamp/id ordering сохранены.
- Локально 75/75 тестов уведомлений, TypeScript PASS. Новая регрессия: 95 записей, одинаковые timestamps, 4 страницы, UTC/Warsaw/New York/Honolulu, без пропусков/повторов; чужие и несуществующие cursors отклоняются.
- CI exact HEAD **PASS**: [notification regressions](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49339778036) — 75/75, 0 skipped; [release-checks + ACL + structure/lock gates](https://github.com/reziflowcloud-netizen/reziflow-cloud/actions/runs/49339778056) — все jobs success. Checkout SHA и выполнение новых тестов проверены по CI log.
- [Границы доказательств и отдельный baseline non-UTC push finding](https://github.com/reziflowcloud-netizen/reziflow-cloud/blob/116a878479b3f0c28b1d2cab267d99acf6d65472/docs/notification-pagination-qa.md).

## Подготовка безопасности

- SSL Enforcement: **OFF**, непосредственно прочитан в авторизованном Dashboard правильного проекта; совпадение проекта с утверждённой защищённой конфигурацией проверено. Настройка не менялась.
- [План безопасного включения и разделения ролей PostgreSQL](security-preparation-20261214.md): инвентаризация клиентов/TLS/ролей, изолированные проверки, отдельно согласованный переход, reconnect/monitoring/rollback. Роли, grants, credentials и Vercel environment не менялись.
- Исторический аудит Lead/Client/Case: **BLOCKED до SQL**, Direct endpoint утверждённой конфигурации не разрешился в DNS. Одна ограниченная попытка с verify-full и timeout; без смены endpoint, pooler fallback или ослабления TLS. Подключение/запрос не состоялись, поэтому агрегированные количества по всем категориям **неизвестны**, а не нулевые. Никаких персональных данных или идентификаторов клиентов не извлекалось.
- Missing/inactive назначения выделены в плане отдельно; несовпадение валидной пары User/Employee не считается автоматически нарушением. Исторический RESTORED_DATA_MISMATCH оставлен отдельной отложенной задачей; новый Production backup не создавался.

## LegalHub AI: исключительно вариант A

[Архитектурный план Analytics API + MCP](legalhub-ai-analytics-architecture.md) привязан к фактическим моделям CRM и включает определения доступных метрик, ограничения данных, tenant isolation, read-only tools, OAuth/grants/revocation, серверные расчёты, лимиты, privacy suppression, синтетическую среду и GDPR/договорную проверку.

Организации подключают **свои аккаунты ChatGPT и Claude** к одному LegalHub Analytics API через MCP. Отдельный AI-чат/интерфейс аналитика в CRM, API-ключи OpenAI/Anthropic и вызовы моделей из CRM исключены. Будущая публикация в официальных каталогах OpenAI и Anthropic предусмотрена отдельными этапами проверки и submission; ничего не подключалось и данные CRM провайдерам не передавались. Ссылки на актуальные официальные требования находятся в плане.

## Реальные ограничения / дальнейшие действия

1. Исторические количества: нужен доступный утверждённый защищённый Production endpoint; исправления данных не разрешены.
2. Перед будущим SSL/role cutover необходимо подтвердить реальные deployed client TLS/role параметры; этот план не является разрешением на переключение.
3. До реализации AI предстоит согласовать метрики/категории, privacy release policy, договорные условия конкретных аккаунтов и OAuth hosting. Текущая задача — архитектурная подготовка.
4. В широком локальном security suite остаётся неизменённый baseline: устаревшая static assertion в `hardening.test.mjs` после ранее выпущенного atomic settings merge (63/64 в расширенном локальном запуске). В non-UTC полном notification suite также есть отдельные baseline push-delivery assertions. Они описаны в QA и не замаскированы изменением application logic или CI guards. Новые профильные проверки проходят.

`PROJECT_STATE.md` и `HANDOFF.md` обновлены; старые rollout-разделы сохранены как исторические сведения, а не новая проверка Production.
