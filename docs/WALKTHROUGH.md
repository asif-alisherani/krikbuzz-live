# Krikbuzz Live — evaluator walkthrough

This maps the official problem statement to the implementation, then answers the three walkthrough questions directly. Line-level evidence lives in the code; local test counts are in `FINAL_PROJECT_AUDIT.md`.

## Contract map (required API)

| Requirement | Implementation | Where |
|---|---|---|
| `GET /api/health` → `{"status":"ok"}` | Exact body; `/api/ready` additionally checks PostgreSQL + Redis | `server/src/app.js` |
| Signup / login → `{token, user}` | Bearer JWT (HS256, 2 h, issuer/audience pinned); `user{id,email,name,role,avatarUrl}`; bcrypt-12; auth rate-limited per IP via Redis, **fails closed** if Redis is down; role re-read from DB on every protected request (403 wrong role, 401 bad/expired token) | `server/src/app.js`, `server/src/index.js` |
| `GET /api/matches`, `GET /api/matches/:id` | Public snapshot in a Repeatable-Read transaction: score, legal balls, run rate, next prediction window, cycle | `server/src/app.js` |
| `GET /api/matches/:id/balls?since=` | Persistent ordered log, cursor-validated, `{"balls":[…]}` with `type:"ball"` + increasing integer `seq` | `server/src/app.js` |
| WS `/ws?matchId=&since=` | Replay-then-live hub; non-ball frames (`ready`, chat, commentary) may also appear — clients must filter `type:"ball"` | `server/src/realtime/hub.js` |
| `POST /predictions {innings,over,bucket}` | Buckets `0-5`/`6-10`/`11+`; row locks on match + over; one per fan per over (409 duplicate/closed); window locks at first delivery | `server/src/app.js`, `server/src/scoring/reducer.js` |
| Scoring | **10** exact bucket, **3** adjacent bucket, **0** otherwise; void partial final over | `server/src/scoring/reducer.js` (`[10,3,0][abs diff]`) |
| `GET /leaderboard` | Live cycle standings; finalized cycles use frozen snapshots | `server/src/app.js` |
| `POST /chat {text}` | Fan-only; **5 messages / 10 s** sliding window in Redis (attempts counted); AI moderation **before** insert; abuse → **HTTP 422**; if moderation is unavailable → 503 (never posts unmoderated) | `server/src/ai/chat-limiter.js`, `server/src/ai/moderation.js` |
| `POST /ask {question}` → `{answer}` | Public, rate-limited; LLM only classifies into a bounded intent; the answer is rendered from a DB snapshot (see below); unsupported → refusal text, HTTP 200 | `server/src/ai/ask.js` |
| `POST /simulate` admin-only | `requireAdmin` (403 for fans); confirms the simulator via Redis heartbeat, starting it if needed; demo match only | `server/src/app.js`, `server/src/simulator/manager.js` |

## Mandatory requirements

- **M1 Auth/roles** — server-side role checks on every request; signup always creates a `FAN`; admins are created out-of-band (`npm run admin:create`), never via signup.
- **M2 Live feed** — every delivery is a committed `Ball` row with a match-global `seq` (unique constraint), score projection verified against the immutable log; overs count legal balls only (wides/no-balls tracked separately, no-ball counts as ball faced, wide does not).
- **M3 Realtime** — see walkthrough Q1. Simulator commits a ball every **2.5 s** (< 3 s requirement) in one transaction together with its outbox event; nothing is broadcast before commit.
- **M4 Predictions** — see contract table. Settlement happens transactionally inside the final delivery of the over.
- **M5 Chat** — realtime via the same hub (cycle-checked delivery); rate limit and moderation above.
- **M6a AI commentary** — the simulator transaction writes the ball + a labelled factual `FALLBACK` line + a `COMMENTARY_REQUESTED` outbox job, then returns. A separate AI worker claims the job (`FOR UPDATE SKIP LOCKED`, leases), sends **only** `{legal, batRuns, extraRuns, extraType, wicketType}` to the configured LLM provider (AICredits `mistralai/mistral-nemo` by default; Gemini also supported), and the model may only *select* a lead-in/outcome/closing from a server-validated vocabulary. Invalid output is rejected and retried; the composed line is labelled `AI` and pushed independently over WS. Scoring never waits for the provider. Commentary generation is **English-only by construction** (every selectable phrase is English; `COMMENTARY_LANGUAGE='en'`), which keeps the Hindi UI a zero-provider-cost client-side template translation and avoids pricier non-English output tokens across ~34k calls/day; output length is also capped (`maxTokens: 64`) at the provider boundary.
- **M6b Ask** — see walkthrough Q2.
- **M7 Product quality** — mobile-first responsive UI (320–1440 px tested), loading/empty/error states on every screen, keyboard focus management (dialog focus trap/return, skip link, aria-live regions), reduced-motion support. English/Hindi selector with persisted preference; app-owned strings are translated via curated dictionaries (unknown/user content stays in its original language and is labelled).

## Good to have

- **G1 Two-instance hub** — hubs are stateless: Redis pub/sub wakes them, PostgreSQL is the authority, each socket has a serialized replay pump, and a 1 s reconciliation sweep re-reads `last_seq` from the DB. Run two `api` replicas behind a load balancer; a client reconnects to either and replays from its cursor. (Local two-hub/reconnect tests pass; hosted two-instance proof is a deployment-day check — see checklist below.)
- **G2 Innings summary + 3 highlights** — `GET /api/matches/:id/history/:cycle/innings-summary` (optionally `?innings=1|2`) returns, for each *completed* innings, a one-line summary plus exactly three highlights computed by aggregation over stored balls: top scorer, biggest completed over, and leading bowler (or boundary split). Shown in the UI under Match summary → Innings summaries. A full-match summary with optional AI-assisted sentence ordering already exists (`/history/:cycle/summary`, provider picks ordering only, facts are server-built).

## Bonus (working in code; enable on the live link)

- **Wicket push** (+ result and prediction-opportunity alerts, each separately consented): VAPID web-push, per-device subscriptions, stale/cooldown checks in the push worker. Enable with `--profile push` and VAPID keys (see `docs/PWA_PUSH.md`).
- **Offline PWA scorecard**: installable manifest + service worker caching only the public scorecard/shell (private responses are never cached), labelled offline/stale.
- **Voice Ask**: microphone button in Ask the Match (Web Speech API, `en-IN`/`hi-IN` by UI language); transcript is sent through the same grounded Ask pipeline.

## Walkthrough Q1 — How does a reconnecting fan get missed balls?

1. Every ball is committed to PostgreSQL with a gapless, increasing `seq` **before** any broadcast (transactional outbox).
2. The client remembers its last contiguous `seq` and reconnects to `/ws?matchId=demo&since=<seq>`.
3. The hub captures the durable high-water mark (`last_seq`), then replays **every** ball `> since` in ascending order from the DB in batches — verifying contiguity (`next == cursor + 1`, otherwise it closes so the client reconnects rather than skipping).
4. Only after replay catches up does it send `ready` and switch to live delivery. Live wakeups arrive via Redis, but the pump always re-reads from the DB, and a 1 s reconciliation sweep covers lost wakeups — so a dropped Redis notification can delay but never lose or reorder a ball.
5. Slow consumers (send buffer > 1 MB) are disconnected and replay on reconnect instead of blocking the hub.

## Walkthrough Q2 — How do you stop the AI inventing stats?

The LLM is never asked for a number.

- **Commentary:** the provider receives only the delivery facts and may only *choose* among server-written lead/outcome/closing phrases. The server validates the exact response schema and field set, then assembles the line itself. Anything else is rejected; the labelled fallback is factual, never disguised as AI.
- **Ask:** the model classifies the question into one of `TOP_SCORER | CURRENT_SCORE | RUN_RATE | WICKETS | UNKNOWN`. The answer is then rendered by server code from a Repeatable-Read snapshot (e.g. top scorer = `GROUP BY batter` over stored balls, with ties reported as joint). `UNKNOWN` returns a refusal. There is no code path where model text becomes a displayed statistic.
- **Moderation:** the model returns only `allow|block`; no decision ⇒ no post (fail-closed 503, abuse ⇒ 422).

## Walkthrough Q3 — What breaks first at 100,000 fans?

In order: **(1) the single simulator→PostgreSQL write path** (one transaction per ball is trivial at 0.4 balls/s, but it is the one non-scalable writer — by design there must be exactly one leader, protected by an advisory lock); **(2) WebSocket connection/memory on hub instances** (stateless hubs + Redis pub/sub scale horizontally, but 100k sockets need multiple instances, kernel tuning, and LB idle-timeout care); **(3) PostgreSQL read load from replay/reconciliation** (mitigated by Redis wakeups, but cold reconnect storms would hit the DB — a Redis/append-log read cache or read replicas sit here); **(4) leaderboard/history aggregation** (already snapshot-based for finalized cycles; live views would need caching/materialized counters); **(5) AI provider quota** (per-ball commentary at 2.5 s cadence is ~34,560 calls/day before retries — the shared Redis budget protects the provider and degrades to labelled fallback instead of blocking the feed). The static client is CDN-friendly; chat/Ask/push are already queue-outbox based and scale by adding workers.

## Live-link deployment checklist (do not skip)

1. Create the env file outside source control from `infra/deploy.env.example`: strong `JWT_SECRET` (≥32 chars), `DATABASE_URL`, `APP_ORIGIN` = the exact public HTTPS origin, `WS_ALLOWED_ORIGINS` = same origin, `TRUST_PROXY_HOPS=1` behind the host nginx, the AI provider key — by default AICredits (`AICREDITS_API_KEY`, an `sk-` inference key; model `mistralai/mistral-nemo` via `https://api.aicredits.in/v1/chat/completions`; a Gemini key also works with `AI_PROVIDER=gemini`) — and (bonus) VAPID keys. At AICredits' ~₹2.83/1M input and ~₹2.93/1M output token prices, full per-ball commentary (~34,560 calls/day) costs roughly ₹30/day, so quota is a wallet-balance question (watch `GET /v1/credits`), not a free-tier cap. Set `AI_PROVIDER_RPM` at or below your key's RPM (`GET /v1/key`); the shared Redis budget (`AI_PROVIDER_RPM/RPD`, provider-aware defaults in code) then protects the key and degrades to labelled fallback instead of blocking the feed if credits or RPM run out (HTTP 402/429 are handled as deferrals).
2. `docker compose -f compose.deploy.yml --env-file <env> up -d --build` — the `ai` service now starts by default (it exits loudly without a key); add `--profile push` for wicket-push bonus. `visuals`, `fictional`, `admin` profiles stay off unless wanted.
3. Create an admin: build/run the server image command `npm run admin:create` in the api environment.
4. Run the evaluator-style self-check and require zero FAILs:
   `node scripts/contract-check.mjs https://<live-origin> --chat` (add `--abuse` to prove the 422 path; set `CONTRACT_ADMIN_*` to prove admin simulate).
5. Confirm on the live URL: balls arriving ~every 2.5 s, a second client receiving the same ball within 1 s, Ask answering "Who is the top scorer?", and commentary labels flipping from `FALLBACK` to `AI` as the worker drains jobs.


## Completion pass (account lifecycle, reporting, retention, AI summaries)

Implemented after the initial walkthrough. Email verification remains out of scope by decision.

### Account lifecycle (`/api/auth/*`)
- **Login lockout**: 5 consecutive failures lock the account for 15 minutes (423 `ACCOUNT_LOCKED`); a success resets the counter. Attempts are logged in `login_attempts`.
- **Token revocation**: every token carries a `jti`. `POST /api/auth/logout` revokes the presented token; `POST /api/auth/logout-all` invalidates all sessions via `tokens_valid_after`. Password changes/resets also invalidate earlier tokens.
- **Change password**: `POST /api/auth/change-password` (current + new, at least 8 characters, at most 72 UTF-8 bytes). A wrong current password counts toward lockout.
- **Password reset**: `POST /api/auth/request-reset` is enumeration-safe (identical 200 either way); tokens are stored SHA-256-hashed for 30 minutes and are single-use. This dev build has no mailer: the reset link is printed to the server log (`[password-reset] ... token=...`); open `/?reset=<token>` to finish. Wire a transactional email provider before production.
- **Profile**: `PATCH /api/auth/profile {displayName}`.
- **Delete account**: `DELETE /api/auth/account` (password-confirmed) anonymizes the row to a tombstone (`deleted-<id>@deleted.invalid`, "Deleted fan"), removes the avatar, and kills all sessions. History rows keep FK integrity under the tombstone.

### Reporting (`/api/reports`)
Fans report abusive chat users (`POST /api/reports` with target user, optional chat message, reason SPAM/HARASSMENT/HATE/OTHER). Admins review at `GET /api/admin/reports` and set status via `PATCH /api/admin/reports/:id` (OPEN/REVIEWED/ACTIONED/DISMISSED); every status change writes an `AdminAuditEvent`. The chat UI shows a Report button on other fans' messages.

### Retention worker
`server/src/retention/worker.js` (compose service `retention`, default-on) sweeps hourly: dispatched outbox events (30d), AI usage logs (90d), login attempts (90d), used/expired reset tokens (7d), expired session revocations, push deliveries (30d, raw SQL - that table has no Prisma model), read notifications (90d). `RETENTION_INTERVAL_MS` tunes the cadence; `runRetentionCleanup(db, {dryRun: true})` counts without deleting.

### AI innings summaries (G2 completed)
At each innings completion the simulator emits `INNINGS_SUMMARY_REQUESTED` (when match-summary AI is enabled). The AI worker sends recorded facts only (score, top scorers, top bowler, best over, boundaries) to the provider, which returns a headline, summary and exactly 3 highlights, stored in `innings_summaries` with source `AI`; provider failures fall back to the deterministic recorded-balls text (source `FALLBACK`). `GET /api/matches/:id/history/:cycle/innings-summary` prefers the stored row and marks `source: "AI"`. The match-level style picker is unchanged.

### Parallel commentary
`COMMENTARY_CONCURRENCY` (default 3, max 10) claims that many commentary jobs per batch and processes them concurrently; per-job leasing and lease-checked finalization are unchanged.

### Provider health
`GET /api/admin/ai/health` probes the configured provider with one tiny JSON call (cached 30s) and returns `ok|degraded|not_configured` with provider, model and latency.

### Avatars on local disk
`AVATAR_STORAGE=local` writes processed WebPs to `AVATAR_STORAGE_DIR` (default `data/avatars`, a named volume for the api service) named `<userId>-<version>.webp`; serving checks the file first and falls back to the database. `database` remains the default.

### Frontend
First-visit language banner (English/Hindi) when no preference is saved; forgot-password flow in the sign-in dialog; reset-password card at `/?reset=...`; Account security card on the profile page (display name, change password, sign-out-all, delete account); chat Report button. Profile match history was already cursor-paginated (Prev/Next) and remains so.

### Still open (unchanged)
Admin MFA, calibrated win-probability, fictional-mode switch-back/transfers, real email delivery for resets, and a live PostgreSQL/Redis/Docker verification run (see the analysis report for the full list).


### Win-probability calibration
The Monte Carlo estimator is now Platt-calibrated against recorded matches. `POST /api/admin/win-probability/calibrate` (admin only, rate-limited, optional `{maxCycles}` up to 200) replays recent completed cycles through the strict recorded-cycle evaluator (checkpoints every 3 legal balls, 128 rollouts each), pairs each predicted first-batting-team probability with the actual outcome, and fits `sigmoid(a * logit(p) + b)` by Newton iterations on log-loss. The fit is stored in `win_probability_calibrations` (with reliability buckets) and applied live by `GET /api/matches/:id/win-probability`, which gains a `calibration: {applied, sampleSize}` field while keeping its existing shape and 100.0 total. `GET /api/admin/win-probability/calibration` returns the latest fit. Calibration needs at least 30 checkpoints with both outcomes, otherwise it returns 422 and the raw model keeps serving. Until an admin runs it, behaviour is unchanged.

### Fictional fixtures switch-back
Fixture mode now has an explicit admin setting (`fixture_mode_settings`) that overrides the simulator's env/prior-cycle latch. `GET /api/admin/fixtures/mode` shows the effective mode and its source (`admin-setting`, `env`, `prior-fictional-cycle`, or `standard`); `POST /api/admin/fixtures/mode {fictionalEnabled, reason}` switches it. The simulator resolves the mode each tick and it takes effect from the next cycle - switching back to STANDARD stops fictional fixture planning even though fictional cycles exist in history. Without any admin setting, behaviour is exactly as before.


### Admin UI for the completion features
The standalone admin panel (`admin/`) now also has: a **Fan reports** queue (status filter + Review/Action/Dismiss with audit), a **Fixture mode** panel (current mode/source + switch-back controls with reason), a **Win-probability calibration** panel (current fit, reliability bucket table, Run calibration), and an **AI provider health** panel (on-demand provider probe). All four are in the admin app's EN/HI interface and refresh with the dashboard.


### User management (admin)
The standalone admin panel now has a **User management** panel backed by `GET /api/admin/users` (search, role/status filters, cursor paging), `GET /api/admin/users/:id` (profile + activity counts: predictions, chat messages, reports submitted/against), and `PATCH /api/admin/users/:id` (role and/or active flag, reason required, rate-limited, audited via `AdminAuditEvent`). Guards: admins cannot modify their own account, deleted tombstone accounts cannot be patched, and the last active administrator cannot be demoted or deactivated. The panel marks your own row and disables its controls.


### Final-audit section A hardening (mailer, DB roles, ops alerting, backups)
- **Password-reset email:** reset links are now delivered by email via `SMTP_URL` (any SMTP relay; `MAIL_FROM`, `APP_BASE_URL` optional — falls back to `APP_ORIGIN`). The reset token is **never logged**; if no mailer is configured the API still answers generically but nothing is delivered (server log says so, without the token). Staging check: start the `mail` profile (`docker compose --profile mail up -d mailpit`), set `SMTP_URL=smtp://mailpit:1025`, request a reset, and read the captured mail at http://127.0.0.1:8025.
- **Database least-privilege:** Compose now builds a per-service `DATABASE_URL` from `MIGRATE_DB_PASSWORD` / `API_DB_PASSWORD` / `WORKER_DB_PASSWORD`: migrate role (DDL), api role (default for the API), worker role (simulator/outbox/AI/retention/push/visuals/seeds — DML only). Roles are created on a fresh postgres volume by `infra/postgres/init-roles.sh` + `create-roles.sql`. **Existing volumes:** run `create-roles.sql` once as the superuser with the four psql variables (`migrate_password`, `api_password`, `worker_password`, `target_db`) shown in that file, set the three passwords in your env file, then recreate services. Passwords must be URL-safe (they are interpolated into URLs).
- **Admin UI deployment:** `admin-web` is no longer profile-gated — it starts by default bound to `127.0.0.1:8081` with a healthcheck (same for `web` on 8080). Keep the host TLS + operator IP/VPN allowlist in front of it; admin APIs still require ADMIN auth.
- **Operations health + alerts:** `GET /api/admin/ops` (admin-only) returns dependency checks, DB size, queue depths (outbox/commentary/push), worker heartbeats, AI provider + budget summary (never the key), calibration freshness, and derived alerts with thresholds from `OPS_OUTBOX_ALERT_THRESHOLD` (1000), `OPS_COMMENTARY_PENDING_ALERT_THRESHOLD` (500), `OPS_COMMENTARY_FAILED_ALERT_THRESHOLD` (50). The standalone admin app has an **Operations health** panel. For external alerting run `scripts/ops-alert-check.mjs` from cron/systemd (exit 0 ok / 1 warn / 2 critical / 3 failed; `OPS_ADMIN_TOKEN` or `OPS_ADMIN_EMAIL`+`OPS_ADMIN_PASSWORD`, optional `OPS_ALERT_WEBHOOK_URL`, `--dry-run` supported).
- **Backups:** scripts are unchanged in design (consent guards, pipefail, umask 077, atomic publish) and were exercised end-to-end with stubbed `age`/`pg_dump`/`psql`/`pg_restore` binaries this session (refusals exit 2; stubbed backup/restore complete). A real run still requires `age` + a reachable PostgreSQL — do it on staging and verify off-host restore per the script output.
- **AI smoke preflight:** `node scripts/ai-provider-smoke.mjs --preflight` validates provider configuration with **no network calls** (also fixed missing imports that would have crashed the billable path). The billable run remains user-executed: `CONFIRM_BILLABLE_AI_TEST=yes node --env-file=.env scripts/ai-provider-smoke.mjs`.


### Final-audit section B completion
- **Retention complete:** the retention worker now also sweeps `chat_messages` (90 d), `match_reactions` (180 d), `match_poll_votes` and `custom_match_poll_votes` (180 d). Every period is env-configurable (`RETENTION_CHAT_DAYS`, `RETENTION_REACTIONS_DAYS`, `RETENTION_POLLS_DAYS`, plus per-table `RETENTION_*_DAYS` for the original sweeps); **0 disables a sweep**. Report rows keep their text snapshots, so sweeping chat does not erase report evidence. (Also fixed: the retention worker heartbeat used an unregistered service name and would have crashed on startup; it now reports as `retention` and appears in ops health.)
- **Predictions limiter:** `POST /api/matches/:id/predictions` now counts attempts per fan (30 per 10 min, Redis-backed in the API process) before the transactional lock — 429 + `Retry-After` over the limit, fail-closed 503 if the limiter is unavailable.
- **S3 avatar storage:** `AVATAR_STORAGE=s3` stores processed WebP avatars in any S3-compatible bucket via a dependency-free SigV4 client (`server/src/avatars/s3-storage.js`): `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` (MinIO), `S3_PREFIX`. Keys mirror the local layout; the API proxies bytes with the same headers/cache contract as database/local modes. Misconfiguration fails fast at startup.
- **In-client admin parity:** the fan client's ADMIN screen now includes Fan reports, User management, Fixture mode, Win-probability calibration, and AI-provider/Operations health panels (same endpoints and guards as the standalone admin app).
- **Supervisor production mode + fencing:** the supervisor can now run in competition mode, but only with the full explicit acknowledgement set (`SUPERVISOR_ENABLED`/`SUPERVISOR_CLIENT_ENABLED` + same-UID + coordinated-workers acks + `SUPERVISOR_PRODUCTION_ACK`); gates live in `supervisor/settings.js` (`supervisorClientGate`/`supervisorServerGate`) and per-call checks only validate the mode value. The same-UID capability-file trust boundary is unchanged — protect the capability file and socket directory, and run only coordinated workers (`WORKER_COORDINATION=required`). Worker heartbeats now carry the operating mode (and the simulator its policy version); `/api/admin/ops` alerts on `SERVICE_MODE_MISMATCH` and `SERVICE_POLICY_VERSION_MISMATCH`, which is how mixed-version fleets surface.
- **Env parity:** every key in `infra/deploy.env.example` is now also present in the root `.env.example` (and vice versa-documented); `scripts/check-deployment.py` fails if the deploy template gains a key the root template lacks.


### Final re-audit (post section A+B)
A fresh full audit after the section A/B work found no remaining code defects: server suite 156 pass / 0 fail (85 DB-gated skips), client i18n 7/7, both builds pass, all Hindi guards pass (137 server messages, 87 admin strings, fan static clean), deployment checker (incl. env-parity and DB-role assertions) and safety tests pass, `npm audit` 0, Prisma valid (47 models, 35 migrations, 86 API paths, 91 test files). Remaining work is environmental or by decision: run the billable AI smoke and first calibration with your key/live DB, push the git repo so hosted CI executes the zero-skip suite, staging-verify Docker/Azure/HTTPS/backups/load/devices, and the deferred scope (email verification, admin MFA, seasons/fantasy/3D). `docs/REMAINING_WORK.md` predates this session and is partially superseded by this walkthrough and `KrikBuzz_Final_Audit.md`.
