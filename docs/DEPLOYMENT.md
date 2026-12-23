# Planora — Deployment & Operations Runbook (`WP-8D`)

**Scope:** Production build, serverless/free-tier PostgreSQL pooling, migrations, health monitoring, backup/restore, and incident response for Planora.  
**Related:** [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md), [ARCHITECTURE.md](ARCHITECTURE.md), [SECURITY.md](SECURITY.md)

---

## 1. Deployment Prerequisites

- **Runtime:** Node.js 24 LTS (`>= 20.x`), Next.js `16.5.2` App Router (`npm ci`, `npm run build`, `npm run start`).
- **Database:** Managed PostgreSQL 16–18 (e.g., Supabase PostgreSQL) with **separate** databases for development (`planora_dev`), integration testing (`planora_test`), and production.
- **Network & TLS:** Database must not be publicly open without TLS (`DB_SSL_MODE=verify-full` or `require` in production).
- **AI Gate (`D-041`):** Unless `D-041` is explicitly resolved and authorized by the Product Owner, `VERIFIED_FREE_TIER_MODELS = []` remains fail-closed (Classic To-Do + Auth + Persistence run normally; `/api/chat` returns `503 MODEL_UNAVAILABLE`).

---

## 2. Required Environment Variable Names (No Secret Values)

| Variable                                                            | Required?                    | Purpose                                                                                                             |
| ------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | **Yes**                      | Pooled PostgreSQL runtime connection string (e.g., Supabase Transaction/Session Pooler on port `6543`).             |
| `DIRECT_DATABASE_URL`                                               | Recommended                  | Direct PostgreSQL connection string (port `5432`) used **only** by `drizzle-kit migrate` in CI/ops.                 |
| `DB_POOL_MAX`                                                       | Optional (`5`)               | Max `pg.Pool` clients per Node/serverless instance (`1..20`). Keep `<= 5` on free-tier serverless.                  |
| `DB_POOL_IDLE_TIMEOUT_MS`                                           | Optional (`10000`)           | Idle client release timeout (`1000..60000` ms).                                                                     |
| `DB_POOL_CONNECTION_TIMEOUT_MS`                                     | Optional (`5000`)            | Connection acquire timeout (`1000..30000` ms).                                                                      |
| `DB_SSL_MODE`                                                       | Optional                     | `disable`, `require`, or `verify-full` (defaults to `verify-full` in `NODE_ENV=production` for non-localhost URLs). |
| `APP_TIMEZONE`                                                      | Optional (`Asia/Kolkata`)    | Valid IANA timezone for time-of-day scene, Today/Upcoming bounds, and ₹25 monthly budget reset.                     |
| `SESSION_TTL_DAYS`                                                  | Optional (`7`)               | Sliding session cookie lifetime (`1..30` days).                                                                     |
| `AI_PROVIDER`                                                       | Optional (`google`)          | Must be `google`.                                                                                                   |
| `GEMINI_API_KEY`                                                    | Optional                     | Google AI Studio key (only needed once `D-041` is authorized).                                                      |
| `AI_MODEL_FAST`, `AI_MODEL_ADVANCED`, `AI_MODEL_FALLBACK`           | Optional                     | Logical Gemini role model IDs (blocked until `D-041` verified).                                                     |
| `AI_MONTHLY_BUDGET_INR`, `AI_BUDGET_WARN_PCT`, `AI_USD_TO_INR_RATE` | Optional (`25`, `80`, `85`)  | Application-level estimated AI budget ceiling & conversion rate.                                                    |
| `MAX_AGENT_STEPS`, `MAX_HISTORY_MESSAGES`, `MAX_OUTPUT_TOKENS`      | Optional (`8`, `30`, `1024`) | Hard agent execution and context bounds.                                                                            |
| `LOG_LEVEL`                                                         | Optional (`info`)            | `debug`, `info`, `warn`, or `error`.                                                                                |

---

## 3. Runtime vs Migration Credentials

- **Runtime App:** Uses `DATABASE_URL` pointing to the pooled endpoint (e.g., Supabase PgBouncer) with a least-privilege application role and bounded `DB_POOL_MAX=5`.
- **Migrations (`drizzle-kit migrate`):** Uses `DIRECT_DATABASE_URL` (falls back to `DATABASE_URL` if unset) so DDL locks and schema migrations bypass transaction pooler restrictions. Never run `drizzle-kit push` against production.

---

## 4. Database Migration Procedure

1. Verify `DIRECT_DATABASE_URL` points to the target environment (never run test commands against production).
2. Review generated SQL in `drizzle/*.sql` before applying.
3. Run `npm run db:migrate` from a controlled CI/ops environment.
4. Confirm `GET /api/health` returns `200 OK` (`"database": "connected"`).

---

## 5. Health Checks & Post-Deploy Smoke Tests

1. **Health Endpoint (`GET /api/health`):** Returns `200 OK` with `{ status: "ok", app: "ok", database: "connected", timestamp }` or `503 Service Unavailable` when DB is unreachable.
2. **Production Gating:** Verify `GET /chat-test` returns `404` in `NODE_ENV=production` (`FIND-4-04`).
3. **Auth Boundary:** Verify `GET /api/tasks` without a session cookie returns `401 UNAUTHORIZED`.
4. **Classic Smoke:** Register/sign in, create/complete/delete a task, sign out, and confirm `401` after logout.
5. **Security Headers:** Confirm `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, and `Strict-Transport-Security` are present.

---

## 6. Database Connection Monitoring & Pool Lifecycle

- `src/db/client.ts` reuses a `globalThis` singleton `pg.Pool` per Node/serverless worker with `allowExitOnIdle: true` and an idle `pool.on('error')` logger (`db_pool_idle_error`) that never logs connection strings.
- Monitor active connections vs database `max_connections` in the Postgres host dashboard; if `remaining connection slots are reserved` errors appear, lower `DB_POOL_MAX` (e.g., `2`–`3`) or verify `DATABASE_URL` uses the transaction pooler port.

---

## 7. Rollback Procedure

- **Application Rollback:** Redeploy the previous known-good container/build artifact on the hosting platform.
- **Schema Rollback:** Do **not** run destructive `DROP`/`TRUNCATE` commands blindly. Prefer forward-fix additive migrations; if an unapplied or newly applied migration must be reverted, restore from the pre-migration database snapshot/PITR point taken before deployment.

---

## 8. Backup & Recovery Considerations

- Enable automated daily backups (and Point-in-Time Recovery if available on the Postgres plan) before production traffic.
- Periodically test restoring a snapshot into an isolated staging/test database and run `GET /api/health` + smoke queries.
- Never copy production data containing user credentials/sessions into local dev environments.

---

## 9. Incident Response & Troubleshooting

- **Startup Failure (`Invalid environment configuration`):** `src/instrumentation.ts` calls `getEnv()` on boot; check missing `DATABASE_URL` or invalid `APP_TIMEZONE`/`DB_POOL_*` values in host secrets.
- **`503` on `/api/health`:** Check DB host availability, TLS (`DB_SSL_MODE`), or exhausted connection slots (`db_pool_idle_error` in logs).
- **`429 RATE_LIMITED`:** Expected when `/api/chat` (`20/60s` per user) or `/api/auth/{login,register}` (`15/60s` per IP) bursts occur.
- **Key/Secret Exposure:** Immediately rotate `GEMINI_API_KEY` or DB credentials in the host secret store and revoke active `sessions` (`UPDATE sessions SET revoked_at = now()`) if session compromise is suspected.

---

## 10. Free-Tier Operational Constraints

- **Rate Limiter Scaling Limitation (`WP-8C`):** `src/lib/rate-limit.ts` is in-memory per Node/serverless instance (`MAX_BUCKETS = 10_000`). Multi-instance production scaling requires a shared store (e.g., Redis/Upstash) in a future release.
- **Serverless Streaming Timeouts:** Free-tier serverless functions often enforce `10s`–`60s` execution caps; `MAX_AGENT_STEPS=8` and `MAX_OUTPUT_TOKENS=1024` bound AI run duration.
- **Single-Region Free Postgres:** Connection limits on free tiers are tight (`15`–`60` direct connections); always use the pooled `DATABASE_URL` with `DB_POOL_MAX <= 5`.
