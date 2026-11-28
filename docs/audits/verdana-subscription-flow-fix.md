# Аудит и исправления логики подписок Verdana

## Дата, ветка, commit SHA и резюме

- Дата: 2026-11-28
- Ветка: `v0/remnawave-api-fix`
- Commit реализации: `cf3b703d597f012792c059a5364e155babb35daa`
- Резюме: карточка подписки теперь открывает детали выбранной подписки, а покупка без `subscriptionId` в мультитарифном режиме не получает произвольную существующую подписку как цель. Согласованы переходы продления, смены тарифа, докупки трафика и подключения; добавлены различимые состояния ошибок/пустых данных, тарифные фильтры для Grid/Lite, защита от повторного выбора и тесты. Пользовательские изменения работают поверх текущих API и платежных правил.

## Проблема → корневая причина → файлы → решение

| Проблема | Корневая причина | Изменённые файлы | Решение |
|---|---|---|---|
| Карточка `/subscription/:id` уводила в покупку/смену тарифа | Legacy redirect трактовал ID как контекст покупки; действия карточек смешивали детальный и покупной маршруты | `apps/cabinet/src/App.tsx`, `pages/LegacySubscriptionRedirect.tsx`, `pages/Subscriptions.tsx`, `pages/Dashboard.tsx`, `pages/DashboardLite.tsx`, `components/dashboard/SubscriptionCardActive.tsx`, `components/dashboard/SubscriptionCardExpired.tsx`, `components/subscription/PurchaseCTAButton.tsx`, `utils/legacySubscription.ts` | `/subscriptions/:id` закреплён за экраном выбранной подписки; legacy URL перенаправляется на детали. Новая покупка остаётся отдельной, а явные «Сменить тариф»/«Перейти на тариф» сохраняют scoped `subscriptionId`. |
| Новая покупка могла получить действующую подписку как цель | Backend выбирал строку по пользователю/тарифу даже при отсутствии явно выбранного ID | `apps/bot/app/cabinet/routes/subscription_modules/helpers.py`, `.../purchase.py`, `apps/bot/app/database/crud/subscription.py`, `tests/cabinet/test_tariff_purchase_context.py` | В мультитарифном режиме без ID цель не выбирается; переданный ID разрешается только через ownership-проверку, чужой/удалённый ID не подменяется другой подпиской. Quote/preview/confirmation сохраняют выбранный контекст. |
| Ошибочный ответ «Все тарифы куплены» | Флаг сравнивал количество исторически купленных тарифов с размером каталога | `apps/bot/app/cabinet/routes/subscription_modules/purchase.py`, `tests/cabinet/test_tariff_purchase_context.py` | Сравниваются ID доступного каталога и купленные ID; пустой каталог не обозначается как полностью купленный. Добавлены проверки partial/all/empty/promo-catalog cases. |
| Grid и Lite показывали разные тарифы и действия | Фильтрация доступности, повторно купленных и текущих тарифов была разнесена по компонентам | `apps/cabinet/src/components/subscription/purchase/TariffPickerGrid.tsx`, `TariffPickerLite.tsx`, `tariffAction.ts`, `sheets/SwitchTariffSheet.tsx`, `PurchaseCTAButton.tsx` | Общие правила доступности и действий применяются в обоих вариантах; scoped flow исключает текущий и повторно купленный тариф, пустое состояние не обещает невозможное действие, направление switch предварительно сверяется с серверными разрешениями. |
| Продление возвращало на витрину, limited-кнопка вела в каталог | Success/back/traffic действия использовали общий путь покупки вместо выбранной подписки | `apps/cabinet/src/pages/RenewSubscription.tsx`, `pages/Subscription.tsx`, `pages/SubscriptionLite.tsx`, `components/dashboard/SubscriptionCardExpired.tsx` | Успешное продление возвращает на `/subscriptions/:id`, инвалидирует связанные данные и использует существующее уведомление. Докупка трафика ведёт на ту же подписку с `action=traffic`; недоступный сценарий не маркируется как доступный CTA. |
| Ошибка/пустой ответ API выглядели как отсутствие подписки | `undefined`, `null`, ошибка и пустой каталог обрабатывались одинаково | `apps/cabinet/src/pages/Subscriptions.tsx`, `Dashboard.tsx`, `DashboardLite.tsx`, `Subscription.tsx`, `SubscriptionLite.tsx`, `RenewSubscription.tsx`, `SubscriptionPurchase.tsx`, `Connection.tsx`, `utils/trafficRefreshCooldown.ts` | Добавлены раздельные состояния загрузки, ошибки, пустого результата и retry; отсутствующий ID не подменяется другой подпиской. Обновление трафика ограничено cooldown/Retry-After. Для app-config 404 ссылка показывается только через разрешённый fallback с учётом ограничений раскрытия. |
| Проверки не фиксировали новую семантику и старые внутренние вызовы | Тесты не покрывали route semantics/контекст, часть старых фикстур не отражала новые поля моделей и явно выбранное продление | Изменённые тесты под `apps/cabinet/src/**` и `apps/bot/tests/cabinet/**`, включая `test_free_tariff_purchase.py`, `test_purchase_tariff_refund_on_failure.py`, `test_balance_topup_provider_contract.py`, `test_invite_only_landing.py` | Добавлены route/navigation, renewal, connection fallback, cooldown, tariff context и backend catalog tests. В processor сохранена совместимость старого внутреннего request без `payment_mode`/`quote_id` через balance/без-quote defaults; тест продления теперь явно передаёт `subscription_id`. Проверки возврата привязаны к фактическому `_process_tariff_purchase`. |

## Действие пользователя → маршрут/экран до → маршрут/экран после

| Действие | До | После |
|---|---|---|
| Нажать карточку подписки | Иногда `/subscription/purchase?subscriptionId=...` | `/subscriptions/:subscriptionId` — детали этой подписки |
| Открыть старую ссылку `/subscription/:id` | Покупка/смена тарифа | Redirect на `/subscriptions/:id` |
| Купить ещё одну подписку | Могла незаметно стать продлением/сменой текущей | `/subscription/purchase` без ID; в multi-режиме существующая подписка не выбирается автоматически |
| Сменить тариф | Scoped-ссылка могла смешиваться с карточкой/новой покупкой | `/subscription/purchase?subscriptionId=:id` |
| Перейти на тариф со старой legacy-подписки | Общий redirect мог увести всю карточку в покупку или создать дубль | Детали исходной подписки, отдельное scoped-действие с её ID |
| Продлить | Возврат на каталог/неявный target | `/subscriptions/:id/renew`, затем `/subscriptions/:id` выбранной подписки |
| Купить трафик | Каталог тарифов или другой контекст | Панель traffic top-up для той же подписки через `/subscriptions/:id?action=traffic` |
| Подключиться | Ссылка могла потерять ID | `/connection?sub=:id`; fallback не раскрывает запрещённую ссылку |

## Матрица сценариев

Матрица фиксирует поведение маршрутов и уровень имеющейся проверки. Это не утверждение о полном end-to-end прогоне каждой комбинации: системные тесты преимущественно используют mocks/test DB, а полный staging-прогон не выполнялся.

| SALES_MODE | MULTI_TARIFF_ENABLED | Trial | Active | Limited | Expired | Daily | Legacy без tariff_id |
|---|---:|---|---|---|---|---|---|
| classic | false | Сохраняется classic flow; выбранная карточка открывает детали. Специальный trial сценарий classic отдельно не E2E-проверялся. | Детали по ID; существующий classic flow. Маршрут покрыт route tests. | Детали конкретной подписки; CTA не подменяет ID. Полный classic traffic flow на staging не проверен. | Детали/renew выбранной подписки; success ведёт обратно в детали. Полный classic E2E не запускался. | Существующий daily flow сохранён; новые изменения не меняют финансовое правило daily списания. | Остаётся классический сценарий; тарифный scoped conversion для этого сочетания не заявляется. Отдельный E2E не запускался. |
| classic | true | Классическая продажа не использует тарифный каталог как способ выбрать существующую цель; отдельная комбинация classic+multi не E2E-проверялась. | Детали остаются ID-scoped; влияние флага на остальные classic endpoints не подтверждалось интеграционным тестом. | ID выбранной подписки сохраняется; full multi/classic top-up не проверен на стенде. | Переход ведёт к деталям/renew выбранной записи; полный cross-product не проверен. | Существующий daily path; отдельного теста classic+multi нет. | Legacy остаётся в классическом поведении; отдельный тарифный conversion path здесь не подтверждён. |
| tariffs | false | Тарифные UI действия доступны в рамках одиночного режима; trial/renew semantics сохраняются. Частная комбинация всех статусов не прогонялась целиком. | Детали ID-scoped; single-mode использует существующий backend контракт, отдельный полный E2E не запускался. | Traffic action адресует выбранную подписку; UI regression tests покрывают CTA. Backend-панель в staging не проверялась. | Renew остаётся выбранной подпиской; UI tests покрывают состояния renew, но не полный payment provider flow. | Daily renewal UI test проходит; реальных списаний не выполнялось. | Legacy conversion доступен как отдельное действие; legacy picker test проходит. Полный backend/provider conversion не запускался. |
| tariffs | true | Trial conversion/reuse проверяется отдельными pytest cases; общий пользовательский multi-provider flow не E2E-проверен. | Без ID — новая покупка; с явным ID — выбранная подписка. Backend context tests и UI route tests проходят. | Действия остаются привязаны к ID; limited/traffic UI tests есть, полный multi traffic provider flow на стенде не проверялся. | Renew/success возвращают на выбранные детали; regression tests проходят, реальные gateway оплаты не запускались. | Daily-specific UI flow покрыт тестом; no real charge/panel sync. | Карточка остаётся деталями; «Перейти на тариф» — scoped conversion. Legacy UI tests проходят; полного Remnawave E2E нет. |

### НЕ ИСПРАВЛЕНО / не подтверждено

- Не выполнен полный end-to-end прогон всех 24 комбинаций режима продаж, multi-флага и статуса подписки. В матрице выше отмечены случаи, подтверждённые только существующей логикой/моками.
- Не проводились реальные платежи, живые операции с БД или Remnawave; provider settlement и multi-step сценарии требуют ручной проверки на тестовом стенде.
- Браузер открыт на локальном preview (`http://localhost:5174`) и показывает экран входа. Без тестовой учётной записи аутентифицированные детали подписки вручную в браузере проверить нельзя; они проверены компонентными/route тестами.
- Полный `npm run test` остаётся красным из-за 8 посторонних существующих тестовых ошибок: coverage ключей `zh`/`fa`, `infoLanguageCache`, `supportMedia` (Router context) и `classicDevicePrice` (устаревшая сигнатура ожиданий). Целевые 19 файлов проходят: 121 тест.
- Полный `uv run --locked --group dev pytest tests/cabinet` остаётся с одной посторонней ошибкой `tests/cabinet/test_branding_favicon.py::test_empty_name_falls_back_to_v`; остальные 2 255 тестов проходят, 5 пропущены.
- Полный `npm run check` проверяет 1 172 файла и завершается с 10 ошибками, 231 предупреждением и 103 информационными сообщениями; установленный Biome 2.5.14 также сообщает о schema 2.5.3. При этом отдельная проверка всех 38 изменённых frontend-файлов проходит.

Ручные шаги для тестового стенда: проверить карточку в full и lite режимах; отдельно нажать «Купить ещё», «Сменить тариф», «Продлить», «Купить трафик» и «Подключиться» на одной и нескольких подписках; проверить trial/legacy/limited/expired/daily; сверить ID в quote/preview/confirmation и в результате; проверить rate limit/cooldown, скрытие ссылок, upgrade/downgrade запреты и баланс до/после без production credentials.

## Изменённые файлы и назначение

### Backend

- `apps/bot/app/cabinet/routes/subscription_modules/helpers.py` — разрешение целевой подписки без произвольного fallback при отсутствии ID в multi-режиме.
- `apps/bot/app/cabinet/routes/subscription_modules/purchase.py` — target ID, вычисление all-tariffs-purchased по доступному каталогу, совместимость внутренних balance/quote вызовов.
- `apps/bot/app/database/crud/subscription.py` — ownership-safe lookup/повторное использование целевой подписки для purchase/conversion.
- `apps/bot/tests/cabinet/test_balance_topup_provider_contract.py` — fixture payment config содержит все поля действующей модели.
- `apps/bot/tests/cabinet/test_free_tariff_purchase.py` — явный `subscription_id` в тестах продления существующей записи; отдельная новая покупка остаётся без ID.
- `apps/bot/tests/cabinet/test_invite_only_landing.py` — фикстуры paid guest purchase отражают обязательное поле `source`.
- `apps/bot/tests/cabinet/test_purchase_tariff_expired_trial_reuse.py` — проверка trial/expired target на обновлённый контракт.
- `apps/bot/tests/cabinet/test_purchase_tariff_refund_on_failure.py` — AST checks адресуют processor, в котором фактически находится refund guard.
- `apps/bot/tests/cabinet/test_tariff_purchase_device_quote.py` — тесты quote/selected target обновлены под явный контекст.
- `apps/bot/tests/cabinet/test_tariff_purchase_context.py` — проверки пустого/полного/частичного каталога, изменённой промогруппы, unscoped multi target и ownership 404.

### Cabinet frontend

- `apps/cabinet/src/App.tsx` — канонические и legacy маршруты деталей.
- `apps/cabinet/src/pages/LegacySubscriptionRedirect.tsx` — redirect старого URL на страницу деталей.
- `apps/cabinet/src/pages/Subscriptions.tsx` — navigation карточек и явные loading/error/empty состояния.
- `apps/cabinet/src/pages/Dashboard.tsx`, `DashboardLite.tsx` — переходы карточек, разделение error и empty, независимое действие новой покупки.
- `apps/cabinet/src/pages/Dashboard.test.tsx`, `dashboardLite.test.tsx`, `subscriptionsNavigation.test.tsx` — маршруты/действия карточек.
- `apps/cabinet/src/pages/Subscription.tsx`, `SubscriptionLite.tsx` — загрузка выбранной подписки, отсутствующий ID, retry, scoped legacy conversion и действие traffic.
- `apps/cabinet/src/pages/subscriptionLite.test.tsx`, `subscriptionRouteSemantics.test.tsx` — состояние деталей и канонический route.
- `apps/cabinet/src/pages/SubscriptionPurchase.tsx`, `subscriptionPurchaseLite.test.tsx` — новая покупка отдельно от scoped flow.
- `apps/cabinet/src/pages/RenewSubscription.tsx`, `renewSwitchCheckout.test.tsx`, `renewSubscriptionSuccess.test.tsx` — back/success target и обновление выбранной подписки.
- `apps/cabinet/src/pages/Connection.tsx`, `connectionFallback.test.tsx` — безопасный fallback подключения и запрет раскрытия ссылки при недоступной конфигурации.
- `apps/cabinet/src/utils/trafficRefreshCooldown.ts`, `trafficRefreshCooldown.test.ts` — cooldown для обновления трафика.
- `apps/cabinet/src/utils/legacySubscription.ts`, `legacySubscription.test.ts` — различение legacy redirect и scoped tariff-selection действия.
- `apps/cabinet/src/components/dashboard/SubscriptionCardActive.tsx`, `SubscriptionCardExpired.tsx` — ссылки на детали, renewal и допустимый traffic action.
- `apps/cabinet/src/components/dashboard/subscriptionCardExpiredRenew.test.tsx`, `subscriptionCardLayout.test.tsx` — проверка CTA и раскладки карточек.
- `apps/cabinet/src/components/subscription/PurchaseCTAButton.tsx` — отдельное действие новой покупки.
- `apps/cabinet/src/components/subscription/bestValuePeriod.test.tsx` — сохранение выбора периода продления.
- `apps/cabinet/src/components/subscription/purchase/TariffPickerGrid.tsx`, `TariffPickerLite.tsx`, `tariffAction.ts` — согласованные фильтры тарифов и правила switch/purchase.
- `apps/cabinet/src/components/subscription/purchase/tariffAction.test.ts`, `tariffPickerLite.test.tsx` — доступность действий и совпадение выбора Grid/Lite.
- `apps/cabinet/src/components/subscription/sheets/SwitchTariffSheet.tsx`, `SwitchTariffSheet.test.tsx` — проверка серверного направления switch до подтверждения.
- `apps/cabinet/src/components/subscription/tariffGridHarness.tsx`, `tariffGridLegacy.test.tsx` — тестовый harness и действие legacy «Перейти на тариф».

### Отчёт

- `docs/audits/verdana-subscription-flow-fix.md` — этот фактический аудит с результатами проверок и оставшимися рисками.

## Добавленные/изменённые проверки и результаты

| Команда | Результат |
|---|---|
| `cd apps/cabinet && npm run type-check` | PASS (`tsc --noEmit`) |
| `cd apps/cabinet && npm run build` | PASS (`tsc && vite build`; 3 131 modules transformed) |
| `cd apps/cabinet && npm exec -- biome check src/App.tsx src/components/dashboard/SubscriptionCardActive.tsx src/components/dashboard/SubscriptionCardExpired.tsx src/components/dashboard/subscriptionCardExpiredRenew.test.tsx src/components/dashboard/subscriptionCardLayout.test.tsx src/components/subscription/PurchaseCTAButton.tsx src/components/subscription/bestValuePeriod.test.tsx src/components/subscription/purchase/TariffPickerGrid.tsx src/components/subscription/purchase/TariffPickerLite.tsx src/components/subscription/purchase/tariffAction.test.ts src/components/subscription/purchase/tariffAction.ts src/components/subscription/sheets/SwitchTariffSheet.test.tsx src/components/subscription/sheets/SwitchTariffSheet.tsx src/components/subscription/tariffGridHarness.tsx src/components/subscription/tariffGridLegacy.test.tsx src/components/subscription/tariffPickerLite.test.tsx src/pages/Connection.tsx src/pages/Dashboard.test.tsx src/pages/Dashboard.tsx src/pages/DashboardLite.tsx src/pages/RenewSubscription.tsx src/pages/Subscription.tsx src/pages/SubscriptionLite.tsx src/pages/SubscriptionPurchase.tsx src/pages/Subscriptions.tsx src/pages/dashboardLite.test.tsx src/pages/renewSwitchCheckout.test.tsx src/pages/subscriptionLite.test.tsx src/pages/subscriptionPurchaseLite.test.tsx src/pages/LegacySubscriptionRedirect.tsx src/pages/connectionFallback.test.tsx src/pages/renewSubscriptionSuccess.test.tsx src/pages/subscriptionRouteSemantics.test.tsx src/pages/subscriptionsNavigation.test.tsx src/utils/trafficRefreshCooldown.test.ts src/utils/trafficRefreshCooldown.ts src/utils/legacySubscription.ts src/utils/legacySubscription.test.ts` | PASS — 38 files |
| `cd apps/cabinet && npm run test src/pages/subscriptionRouteSemantics.test.tsx src/pages/subscriptionsNavigation.test.tsx src/pages/subscriptionLite.test.tsx src/pages/Dashboard.test.tsx src/pages/dashboardLite.test.tsx src/pages/subscriptionPurchaseLite.test.tsx src/pages/renewSubscriptionLegacy.test.tsx src/pages/renewDailySubscription.test.tsx src/pages/renewSwitchCheckout.test.tsx src/pages/renewSubscriptionSuccess.test.tsx src/components/subscription/purchase/tariffAction.test.ts src/components/dashboard/subscriptionCardExpiredRenew.test.tsx src/components/subscription/sheets/SwitchTariffSheet.test.tsx src/components/subscription/tariffGridLegacy.test.tsx src/components/subscription/bestValuePeriod.test.tsx src/components/subscription/bestValueConsistency.test.ts src/components/subscription/tariffPickerLite.test.tsx src/pages/connectionFallback.test.tsx src/utils/trafficRefreshCooldown.test.ts` | PASS — 19 files, 121 tests |
| `cd apps/cabinet && npm run test` | FAIL — 2 496 passed, 8 failed across 345 files; unrelated suites listed above |
| `cd apps/bot && uv run --locked --group dev ruff check app/cabinet/routes/subscription_modules/helpers.py app/cabinet/routes/subscription_modules/purchase.py app/database/crud/subscription.py tests/cabinet/test_purchase_tariff_expired_trial_reuse.py tests/cabinet/test_tariff_purchase_device_quote.py tests/cabinet/test_tariff_purchase_context.py tests/cabinet/test_free_tariff_purchase.py tests/cabinet/test_purchase_tariff_refund_on_failure.py` | PASS |
| `cd apps/bot && uv run --locked --group dev ruff check tests/cabinet/test_balance_topup_provider_contract.py tests/cabinet/test_invite_only_landing.py tests/cabinet/test_free_tariff_purchase.py tests/cabinet/test_purchase_tariff_refund_on_failure.py` | PASS |
| `cd apps/bot && uv run --locked --group dev pytest tests/cabinet/test_purchase_tariff_refund_on_failure.py tests/cabinet/test_free_tariff_purchase.py tests/cabinet/test_tariff_purchase_context.py tests/cabinet/test_tariff_purchase_device_quote.py tests/cabinet/test_purchase_tariff_expired_trial_reuse.py` | PASS — 40 passed, 3 skipped |
| `cd apps/bot && uv run --locked --group dev pytest tests/cabinet/test_balance_topup_provider_contract.py tests/cabinet/test_invite_only_landing.py` | PASS — 34 passed |
| `cd apps/bot && uv run --locked --group dev pytest tests/cabinet` | FAIL — 2 255 passed, 5 skipped, 1 unrelated branding favicon failure |
| `cd apps/cabinet && npm run check` | FAIL — full-repo Biome baseline: 10 errors, 231 warnings, 103 infos; changed frontend files pass targeted check |
| `agent-browser open http://localhost:5174 && agent-browser snapshot` | PASS для доступного anonymous login page; авторизованный flow вручную не проверен |

## Сохранено без изменений

- Платёжная семантика: цены, скидки, баланс, idempotency, gateway settlement и существующая логика возврата не переписывались; покупки/оплаты в реальных провайдерах не выполнялись.
- API: внешние endpoints и схемы запросов/ответов не менялись.
- БД: таблицы, миграции и реальные данные не менялись; проверки выполнялись на mocks/test DB.
- Дизайн и тема: сохранялись существующие компоненты и оформление; изменения касаются маршрутов, состояний и доступности действий.
- Секреты, `.env`, Docker volumes, production deployment и живые Remnawave-панели не затрагивались.
