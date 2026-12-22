# PulseFX — NBU Currency Rates, SQLite History & Mobile Calculator on Telegram Serverless

A lightweight Telegram bot and mobile-first **SolidJS 2.0 Mini App** (sized for iPhone 11 `414×896`) running entirely on **Telegram Serverless (`@tgcloud/cli`)** with zero external servers and zero paid API keys.

- **Currencies**: `UAH` (`₴`, primary), `USD`, `EUR`, `GBP`, `PLN` (official NBU API with Frankfurter fallback).
- **SQLite History**: Hourly snapshots (`0 * * * *`) retained for `30` days (`~94 KB`), automatically rolled up to `1` daily closing row afterward (`~47 KB/yr`). On cold start, the backend backfills the last `7` days from the public NBU endpoint (`?date=YYYYMMDD&json`) with zero mock data.
- **5 Mobile Tabs** in a thumb-zone bottom bar: `Rates`, `Calc` (built-in `4×3` numpad that avoids iOS keyboard overlap), `History` (interactive SVG chart with touch scrub), `System` (SQLite disk size, measured latency, V8 limits, error ring buffer), and `Options` (bank spread `0–3%`, manual override, `uk`/`en` language).

---

## 1. Local Development

Requires **Node.js 24+** and npm.

```powershell
npm install
npm run typecheck
npm run build:tgcloud
npm run check:v8
npm run check:nodelinq
npm run build:miniapp
npm test
```

Preview the Mini App locally in a browser (outside Telegram it runs cleanly with an empty local history and no mock data):

```powershell
npm run dev:miniapp
```

---

## 2. Manual Deployment via `@tgcloud/cli`

1. In `@BotFather`, open your bot → **Serverless → ON → CLI Access → Access token** (format: `app<id>:<secret>`).
2. Log in locally once (the token is stored in git-ignored `.tgcloud/`):

```powershell
npx tgcloud login
```

3. Deploy safely (schema and migrations first, then handlers, tasks, endpoints, and Mini App static files):

```powershell
npx tgcloud push tgcloud/schema.js
npx tgcloud migrate
npx tgcloud push
```

Useful diagnostic commands:

```powershell
npx tgcloud status
npx tgcloud diff
npx tgcloud tasks
```

---

## 3. Automated Deployment via GitHub Actions

The workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on every push to `main` (or manually via `workflow_dispatch`):

1. Open **Settings → Secrets and variables → Actions → Repository secrets → New repository secret**.
2. Add the secret with this exact name:
   - **`TGCLOUD_TOKEN`** — the CLI Access Token from `@BotFather` (`app<id>:<secret>`). *(Not the regular Bot API token!)*
   - Make sure it is a **Repository secret** (not an Environment secret unless you add `environment:` to the job).
3. The workflow runs `typecheck`, `build:tgcloud`, `check:v8`, `check:nodelinq`, `build:miniapp`, `test`, and then deploys safely:
   - `npx tgcloud fetch` — syncs the cloud revision into `.tgcloud/` without overwriting local files (avoids the stateless-runner *"project has never synced"* error without blindly bypassing concurrency checks with `--force`).
   - `npx tgcloud migrate --local --dry-run` — logs pending `safe`, `warning`, and `manual` schema changes.
   - `npx tgcloud push tgcloud/schema.js` → `npx tgcloud migrate --safe` → `npx tgcloud push`.
   - Manual `workflow_dispatch` lets you switch `migration_mode` (`safe`, `dry-run`, `yes`).

> **Why `fx_users` instead of `users`?** SQLite / Telegram Serverless flags legacy `CHECK` constraints and dropped columns as `manual`/`warning` migrations that cannot run automatically. Using dedicated additive tables (`fx_users` and `fx_rate_history`) keeps CI migrations 100% `safe`. Drop any legacy tables manually from your bot DB only if you no longer need them.

> Note: `/docs`, `dist/`, `tgcloud/`, `.tgcloud/`, and `.env*` are ignored via `.gitignore`.

---

## 4. Telegram Serverless vs. Self-Hosted VPS: Capabilities & Limits

| Dimension | **Telegram Serverless** (V8 isolate) | **Self-Hosted Server / VPS** (Node.js + Docker) |
| :--- | :--- | :--- |
| **Runtime** | Pure ES2025 JavaScript modules in a V8 isolate next to the Bot API. No `node_modules`, `fs`, `path`, `Buffer`, `process.env`, `setTimeout`, `URL`, `AbortController`, or dynamic `import()`. | Full Node.js / Bun / Python runtime with arbitrary packages, native addons, and background daemons. |
| **Cold start** | Single-digit milliseconds (lightweight V8 isolate). | Always-on process (`0 ms` start, continuous hosting bill). |
| **CPU** | Approximately **`~3 s`** continuous CPU time (`CPU timer exceeded`). I/O wait (`sdk.api` ~6 s) does not count against CPU. **Host CPU % is not exposed.** | Full access to `os.cpus()`, `htop`, Prometheus/Grafana, and long-running jobs. |
| **RAM** | Official limit is **undisclosed**; `process.memoryUsage()` is unavailable inside the isolate. | Explicit RAM allocation (e.g., 512 MB–4 GB) with full profiling. |
| **Module size** | **`≤ 1 MiB`** per module (`PulseFX` minified modules are `~61 KB` each). | Effectively unlimited. |
| **Database** | Built-in SQLite (`sdk/db`, Drizzle-like DSL). **Foreign keys are disabled** (`.references()` fails deployment). No multi-statement `db.transaction` API. Max DB size is undisclosed. | PostgreSQL / SQLite / Redis with full FK, transactions, replication, and backups. |
| **Cache & KV** | Built-in `cache` and `kv`: key `1–128` chars, JSON **`≤ 64 KB`/value**, TTL `1 s – 30 days`. | Redis / Memcached with configurable capacity. |
| **Cron & queues** | 5-field UTC cron in `tgcloud.jsonc` (`0 * * * *`). Delayed `tasks` up to **`24 h`**, at-most-once without cancellation. | System `cron`, BullMQ, Temporal, retries/backoff, exact timers. |
| **Outbound HTTP** | Built-in `fetch` with **`≤ 30 MB`** response body limit. | Unrestricted. |
| **Secrets (`.env`)** | No native secret vault (`.env` equivalent) in early access — PulseFX uses keyless public NBU endpoints only. | `.env`, Vault, Docker/K8s Secrets. |
| **Backups & live logs** | No built-in SQLite dump CLI or streaming production logs (recent errors are captured in the `sys:errors:v2` ring buffer in `sdk/cache` and shown in the **System** tab). | `pg_dump`, `sqlite3 .backup`, Sentry, Loki, `journalctl`. |
| **Operations & cost** | Zero server ops (no VPS, Nginx, TLS, Docker, or OS patching). *(Post-early-access pricing has not been published yet.)* | Monthly VPS bill, TLS renewal, firewall, monitoring, backups. |

### Why the `System` tab doesn't fake host CPU% or RAM
Because Telegram Serverless isolates do not expose host telemetry, the **System** tab reports only honest, verifiable metrics:
1. **SQLite disk size** (`PRAGMA page_count × page_size`, or an explicit row-count estimate if `PRAGMA` is restricted).
2. **Row counts** in `fx_rate_history` and `users`.
3. **Measured handler latency (`ms`)** against the `~3 000 ms` CPU budget.
4. **Optional `navigator.deviceMemory`** (client device hint when supported by the WebView).
5. **Documented platform quotas** and recent errors from `sys:errors:v2`.
