# PulseFX — курси НБУ, історія в SQLite та мобільний калькулятор на Telegram Serverless

Компактний Telegram-бот і mobile-first **SolidJS 2.0 Mini App** (орієнтир — iPhone 11 `414×896`), що працює повністю на нативній платформі **Telegram Serverless (`@tgcloud/cli`)** без власного VPS і без платних API-ключів.

- **Валюти**: `UAH` (`₴`, основна), `USD`, `EUR`, `GBP`, `PLN` (офіційний API НБУ + резервний Frankfurter).
- **Історія в SQLite**: щогодинні знімки (`0 * * * *`) за останні `30` діб (`~94 KB`), старіші автоматично згортаються до `1` денного закриття (`~47 KB/рік`). При холодному старті виконується реальний backfill останніх `7` днів через `?date=YYYYMMDD&json`.
- **5 мобільних табів** у bottom tab bar: `Курси`, `Кальк.` (із вбудованою `4×3` клавіатурою без конфліктів з iOS-клавіатурою), `Історія` (SVG-графік із touch scrub), `Система` (SQLite, затримка обробника, квоти V8, журнал помилок) та `Опції` (спред банку `0–3%`, ручний override, мова `uk`/`en`).

---

## 1. Локальна розробка

Потрібен **Node.js 24+** і npm.

```powershell
npm install
npm run typecheck
npm run build:tgcloud
npm run check:v8
npm run check:nodelinq
npm run build:miniapp
npm test
```

Локальний перегляд Mini App у браузері (поза Telegram працює з порожньою локальною історією без мокових даних):

```powershell
npm run dev:miniapp
```

---

## 2. Ручний деплой через `@tgcloud/cli`

1. У `@BotFather` відкрийте свого бота → **Serverless → ON → CLI Access → Access token** (формат `app<id>:<secret>`).
2. Авторизуйтеся локально один раз (токен зберігається в ігнорованій `.tgcloud/`):

```powershell
npx tgcloud login
```

3. Безпечна послідовність деплою (спочатку схема й міграції, потім код і статика):

```powershell
npx tgcloud push tgcloud/schema.js
npx tgcloud migrate
npx tgcloud push
```

Корисні команди діагностики:

```powershell
npx tgcloud status
npx tgcloud diff
npx tgcloud tasks
```

---

## 3. Автоматичне оновлення через GitHub Actions

У репозиторії налаштовано workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), який запускається на кожен `push` у гілку `main` (або вручну через `workflow_dispatch`):

1. Перейдіть у GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
2. Створіть секрет із точною назвою змінної:
   - **`TGCLOUD_TOKEN`** — значення CLI Access Token із `@BotFather` формату `app<id>:<secret>` *(це НЕ звичайний Bot API token!)*.
3. Workflow автоматично перевіряє типи, збирає `tgcloud/` і `dist/`, ганяє V8/`@nodelinq`/unit-перевірки й виконує `push schema.js` → `migrate --safe` → `push`.

> Примітка: папка `/docs` додана в `.gitignore` і не потрапляє у публічний репозиторій; збірки `dist/`, `tgcloud/` та секрети `.tgcloud/`, `.env*` також ігноруються.

---

## 4. Telegram Serverless vs власний VPS/сервер: реальні можливості та обмеження

| Критерій | **Telegram Serverless** (V8-ізолят) | **Власний сервер / VPS** (Node.js + Docker) |
| :--- | :--- | :--- |
| **Середовище виконання** | Чисті ES-модулі JavaScript (ES2025) у V8-пісочниці поруч із Bot API. Немає `node_modules`, `fs`, `path`, `Buffer`, `process.env`, `setTimeout`, `URL`, `AbortController`, динамічного `import()`. | Повноцінний Node.js / Bun / Python із будь-якими бібліотеками, нативними аддонами та фоновими воркерами. |
| **Холодний старт** | Одиниці мілісекунд (легкий V8-ізолят). | Постійний процес (`0 мс` старт, але платите за 24/7 uptime). |
| **ЦП (CPU)** | Ліміт приблизно **`~3 с`** безперервного CPU (`CPU timer exceeded`). I/O (`sdk.api` ~6 с) не рахується в CPU. **Host % CPU недоступний із коду.** | Повний доступ до `os.cpus()`, `htop`, Prometheus/Grafana, довгих обчислень. |
| **Оперативна пам'ять (RAM)** | Офіційний ліміт **не опубліковано**, метрики `process.memoryUsage()` недоступні в ізоляті. | Фіксована RAM (напр. 512 MB–4 GB) із повним моніторингом. |
| **Розмір коду/модуля** | **`≤ 1 MiB`** на модуль (`PulseFX` після мінімізації займає `~61 KB`/модуль). | Практично необмежено. |
| **База даних** | Вбудована SQLite (`sdk/db`, Drizzle-подібний DSL). **Зовнішні ключі (FK) вимкнено**, `.references()` блокує деплой. Немає `db.transaction` API. Точний розмір БД/ліміт не опубліковані (якщо `PRAGMA` обмежено, вкладка «Система» чесно показує оцінку по рядках). | PostgreSQL / SQLite / Redis із повним контролем, FK, транзакціями, дампами й реплікацією. |
| **Кеш та KV** | Вбудовані `cache` і `kv`: ключ `1–128` символів, JSON **`≤ 64 KB`/ключ**, TTL `1 с – 30 діб`. | Redis/Memcached будь-якого розміру. |
| **Cron і черги** | 5-польовий UTC cron у `tgcloud.jsonc` (`0 * * * *`). Відкладені `tasks` до **`24 год`**, at-most-once без скасування. | Системний `cron`, BullMQ, Temporal, retry/backoff, точні таймери. |
| **HTTP `fetch`** | Вбудований вихідний `fetch`, тіло відповіді **`≤ 30 MB`**. | Без жорсткого ліміту. |
| **Секрети (`.env`)** | Нативного сховища секретів (аналога `.env`) на етапі раннього доступу **немає** — тому PulseFX використовує лише публічний API НБУ без ключів. | `.env`, Vault, Docker/K8s Secrets. |
| **Бекапи та live-логи** | Немає вбудованої команди дампу SQLite чи потокового перегляду прод-логів (останні помилки пишуться у кільцевий буфер `sys:errors:v2` у `sdk/cache` і доступні на вкладці **Система**). | `pg_dump`, `sqlite3 .backup`, Loki/Sentry/journalctl. |
| **Обслуговування та ціна** | Нульове адміністрування (без VPS, Nginx, TLS, Docker, оновлень ОС). *(Офіційну тарифікацію після раннього доступу Telegram ще не опублікував.)* | Оренда VPS, TLS, брандмауер, моніторинг, резервні копії. |

### Чому вкладка «Система» не вигадує `% CPU` і `RAM` хоста
Через ізоляцію V8-пісочниці бот фізично не має доступу до системних лічильників хоста Telegram. Замість фіктивних графіків вкладка **Система** чесно показує:
1. **Фактичний розмір БД SQLite** (`PRAGMA page_count × page_size`, або явну оцінку по кількості рядків, якщо пісочниця обмежує `PRAGMA`).
2. **Кількість знімків** у `fx_rate_history` і користувачів у `users`.
3. **Реальний час виконання запиту (`ms`)** відносно ліміту `~3 000 ms` CPU.
4. **Опціональний `navigator.deviceMemory`** (пам'ять клієнтського пристрою, якщо підтримується WebView).
5. **Офіційні квоти платформи** та останні помилки з буфера `sys:errors:v2`.
