# Krikbuzz Live — Vercel + Voroa + Railway + Aiven

This is an alternative to the single-VM Docker Compose deployment; retain that deployment as a fallback. Hosted quotas and 50-client test results are **not** guaranteed by configuration. Do not publish secrets, enable paid compute without approval, or commit your local secret files.

## Resource split

| Host | Role | Runtime |
| --- | --- | --- |
| Vercel fan project | fan PWA and same-origin REST rewrite | static build |
| Vercel admin project | admin UI and same-origin REST rewrite | static build |
| Voroa | API and native WebSocket hub | cloud Dockerfile, CLOUD_ROLE=api |
| Railway | simulator, outbox, commentary | same cloud Dockerfile, CLOUD_ROLE=workers |
| Aiven | PostgreSQL and Valkey | two managed instances, verified TLS |

Cloudflare is optional for DNS/proxy; existing DigitalPlat DNS is sufficient if custom hostname certificates validate. Keep the existing portfolio DNS records unchanged.

The separately hosted API is the **contract base URL**: https://api.krikbuzz.builtbyasif.qd.je (all /api endpoints plus /ws). Provide this and the fan frontend URL to evaluators. If the evaluation system accepts exactly one origin including UI and /ws, confirm the accepted format before submission; the single-VM deployment already serves all endpoints from one origin. Do not assume Vercel REST rewrites proxy WebSocket upgrades.

## 1. Aiven and initialization

1. Create a **fresh** PostgreSQL database (e.g. krikbuzz_prod); do not reuse an old ledger with the four 2026080100000* migrations. Existing Aiven testing data must be preserved. Free Aiven is limited to 1 GB disk and 20 database connections; a fresh production database on the same service shares the disk and connection quota with existing databases. Check whether the service has enough free space. Prefer a dedicated production service when possible.
2. Create an Aiven Valkey service, obtain its TLS valkeys:// or rediss:// URI. The launcher automatically normalizes valkeys:// to rediss://. PostgreSQL requires its project CA; new Valkey services normally use publicly trusted TLS certificates, so leave AIVEN_VALKEY_CA_PEM blank unless the Valkey Overview offers a project CA download. Copy that CA if offered; actual newlines or literal backslash-n are supported. Do not disable TLS validation.
3. Use the Aiven database owner/migration user for init only, ideally create separate least-privilege API and worker users via the Aiven dashboard/SQL and grant them only necessary runtime SQL operations. The isolated-test grants SQL is expressly not a production provisioning script. Aiven free users and grants differ from the VM's init roles. Verify runtime permissions on a disposable database; using avnadmin in runtime sacrifices role isolation and is not recommended for production.
4. From a local checked-out repo run npm ci and npm run db:generate. Copy infra/cloud.env.example to a private file **outside** the repo, set DATABASE_URL to the fresh DB's URI, AIVEN_POSTGRES_CA_PEM to the correct CA, and run:
   `node --env-file=C:/secure/krikbuzz-cloud.env server/src/deploy/cloud-launch.js init`
   On Linux/macOS use your private absolute env path. With Node's env-file syntax, quote multiline certificate values. This checks the old migration ledger, runs Prisma migrate deploy, executes the idempotent demo seed, and seeds fictional squads. No database is created or deleted by this command. Only one operator should run initialization at a time; do not run alongside old workers. If a migration fails, stop and investigate rather than reset.
5. Add ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD privately and run the same launcher with role admin once. Remove the admin password from the local env file afterward. Do not commit or paste the private config.
6. The launcher constructs distinct Prisma and node-postgres URIs, limits API Prisma pool to four connections and each of three worker processes to two, and additionally uses direct coordination locks (allow four sessions plus headroom). Do not exceed a single worker replica during the free-tier trial. No insecure certificate fallback is implemented.

## 2. Voroa (backend)

- Import GitHub repo, select the deployment branch to test, root = repository root.
- Runtime Docker; Dockerfile path infra/Dockerfile.cloud. PORT is platform-provided (3000 fallback). Health check GET /api/ready; public contract health GET /api/health.
- Set CLOUD_ROLE=api; use the actual private variables listed in infra/cloud.env.example, using runtime DB credentials. Generate a strong random JWT_SECRET, at least 32 characters, and keep it stable across deploys. Redis must use the same Aiven Valkey as Railway. Use the same provider credentials, budget namespace and quota variables on both services.
- Configure the API hostname api.krikbuzz.builtbyasif.qd.je following Voroa's DNS instructions. Use the provider-managed TLS certificate. Start with DNS-only (no Cloudflare proxy) if the nested hostname is not covered by Cloudflare TLS. Do not put the API behind interactive access challenges (evaluators need JSON and WebSockets).
- A free Voroa web service may sleep when nobody visits it; test cold starts. If required, switch to an always-on paid size only after operator approval. Validate direct and rewritten proxy chain behavior before setting TRUST_PROXY_HOPS; zero is conservative but may group clients behind a proxy IP, affecting auth rate limiting. Never blindly enable trust for arbitrary forwarded headers.

## 3. Railway (workers)

- Connect the same GitHub repo and deployment branch, repository root as root, Dockerfile path infra/Dockerfile.cloud via dashboard / RAILWAY_DOCKERFILE_PATH=infra/Dockerfile.cloud. Use Dockerfile builder. Leave default Docker CMD (node server/src/deploy/cloud-launch.js); set CLOUD_ROLE=workers.
- A background container needs no public port or HTTP health-check route. Do not expose it publicly. Select a restart-on-failure policy if offered. The launcher starts simulator, outbox and AI processes, forwards termination, waits for all to exit, and fails the container if any process unexpectedly exits so the platform can restart it. Each worker still uses database leadership/coordination; no remote admin process control is enabled.
- Use the same initialized Aiven database and Valkey credentials/CA configuration, same AI key and budget namespace as Voroa. DEMO_TICK_MS=2500, DEMO_MATCH_GAP_MS=0, COMMENTARY_BATCH_SIZE=5, COMMENTARY_BATCH_WAIT_MS=12500. Disable optional visual, retention deletion and extra summary generation during the initial resource-limited deployment. Worker startup is not a migration step. Only start it after init and API verification.
- Free Railway limits runtime usage and memory. Three Node/Prisma child processes may exceed 512 MB; measure peak memory and actual monthly credit burn, especially during fixture transitions and retries. If not sustainable, use an approved paid Voroa worker service (same Dockerfile and role) or the original VM deployment. Stop the previous worker container before moving to another platform.

## 4. Vercel (two static projects)

Create **two independent Vercel projects** from the same repo/branch. Both have repository root as Root Directory and framework preset Other (explicit build/output overrides). Both use npm ci.

| Setting | Fan | Admin |
| --- | --- | --- |
| Build Command | npm run build | npm run build:admin |
| Output Directory | client/dist | admin/dist |
| Custom domain | krikbuzz.builtbyasif.qd.je | admin.krikbuzz.builtbyasif.qd.je |
| Build env | VITE_WS_ORIGIN=https://api.krikbuzz.builtbyasif.qd.je | none required |

Root vercel.json rewrites /api/* to the API hostname and disables CDN caching for API responses. If a different temporary hostname is used, update the configured rewrite target on the test branch and VITE_WS_ORIGIN together before deployment. REST stays relative so the existing service worker can cache **public** scorecard data offline; WebSockets connect directly to the backend and preserve last-sequence replay. Local Vite and original Nginx deployments remain same-origin by default.

Configure APP_ORIGIN and APP_BASE_URL to the real fan origin; CORS_ALLOWED_ORIGINS and WS_ALLOWED_ORIGINS to comma-separated exact HTTPS origins (fan, admin, and for WebSockets the evaluator/API origin). Add actual test origins explicitly, not wildcard. Do not put any backend keys into VITE_ variables. The admin UI is a public login screen unless independent platform access protection is added; server-side admin roles still enforce access. Verify authentication and optional IP allowlist for admin access.

## 5. AI spend and mandatory features

The cloud launcher defaults to separate validated output for up to five balls per AI request; an incomplete group flushes after 12.5 seconds. The scoring path is unchanged, the immediate factual fallback remains visible, and the AI worker publishes a line per ball when generation succeeds. At 2.5 seconds a nominal full group reduces 34,560 single-ball requests/day to about 6,912 successful batch requests/day (partial groups, failures, retries, Q&A, and moderation increase this). Commentary can be delayed by batch wait and provider latency. The contest's one-second requirement is ball delivery, not provider response; test both ball delivery and eventual per-ball AI coverage. Batching is not guaranteed to fit the INR balance: provider charges by tokens, so monitor actual tokens, quota and wallet. Use the existing provider-budget mechanism, identical settings across both compute hosts. Do not enable paid provider requests without available credit and operator consent.

At the 3-second upper-bound, a 31-day continuous match can produce over 890,000 deliveries; at 2.5 seconds about 1.07M. Storage includes balls, commentary, outbox, history and indexes. Aiven 1 GB may not be enough. Monitor daily PostgreSQL database size, free disk, connection count, failed/pending commentary, booking of backup space, Valkey memory/evictions, simulator cadence, Railway credit and Voroa bandwidth. No retention deletion has been enabled; do not delete evaluation/history data solely to fit a free plan. Provision more durable storage or change hosting if measured growth is unsafe.

## 6. Tests and release acceptance

- Local targeted tests: node --test server/tests/cloud-deploy.test.js server/tests/commentary-batching.test.js server/tests/commentary-parallel.test.js server/tests/commentary-language.test.js client/tests/websocket-url.test.mjs
- npm run build; npm run build:admin
- Existing CI runs full integration tests against disposable Postgres + Redis, including the batched worker integration test. Hosted CI success is not the same as provider success.
- After the operator authorizes the deployed test, use the API origin:
  `node scripts/contract-check.mjs https://api.krikbuzz.builtbyasif.qd.je`
  This creates a test fan; chat/abuse flags can make real moderated AI requests. Run provider smoke only after explicit budget approval.
- From a synchronized machine and with authorization, set BASE_URL=https://api.krikbuzz.builtbyasif.qd.je, CONFIRM_AUTHORIZED_LOAD=yes, CLIENTS=50, DURATION_SECONDS=600; run `node scripts/ws-load-test.mjs`. Measure fan-out <= 1000 ms, cadence <= 3000 ms, no lost or reordered balls, reconnect replay, sustained memory and data growth. Test UI sign-in, score, offline PWA, history, prediction scoring, chat, Ask, per-ball AI coverage and admin privileges on both frontend projects.
- Verify certificate chains, inspect database/worker recovery after a controlled restart, and perform a real backup/restore before calling the deployment ready.

This branch provides code/setup, not completed provisioning. The exact cloud capacity, custom domain ownership, Voroa WebSocket forwarding, Railway memory and credit, Aiven TLS/SQL privileges, actual AI costs and contest evaluation have not been verified against live services.
