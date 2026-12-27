# Krikbuzz Live — deployment handoff

27 December 2026

## Deployment target

Use the latest Drive project folder and a fresh PostgreSQL database for the contest deployment. The Docker Compose deployment includes the fan web app, separate admin web app, API/WebSocket hub, simulator, outbox worker, AI worker, Redis and PostgreSQL. The fictional seed runs before the simulator. The optional push, visuals, retention and mail profiles can be enabled separately when needed.

Do not deploy over a database that already applied any of the four originally misdated `2026080100000*` migrations. Their SQL is unchanged and their folders were renamed to `2027012100000*` so a fresh database can apply them after their dependencies. If reusing an existing database, first check its `_prisma_migrations` history. If those old names appear, stop and reconcile the migration ledger with a backed-up database before deploying. A brand-new Azure VM's PostgreSQL volume avoids that issue.

## Private configuration

On the Azure Linux VM, copy `infra/deploy.env.example` to a private file outside the source tree. Supply unique URL-safe database passwords and a random JWT secret of at least 32 characters. Set APP_ORIGIN, WS_ALLOWED_ORIGINS and APP_BASE_URL to the actual public HTTPS origin. Keep the AI Credits key in this file only. Never put it in frontend code or logs.

The template selects:

- AI_PROVIDER=aicredits
- AICREDITS_BASE_URL=https://api.aicredits.in/v1
- AICREDITS_MODEL=mistralai/mistral-nemo
- DEMO_TICK_MS=5000
- DEMO_MATCH_GAP_MS=60000 (time between the final ball and the next match's first ball)
- FICTIONAL_FIXTURES_ENABLED=true
- COMMENTARY_CONCURRENCY=3
- AI_COMMENTARY_MAX_ATTEMPTS=3
- AI_PROVIDER_RPM and RPD use provider-aware defaults of 30 and 16000 for AI Credits. The background worker reserves 5/min and 1000/day for interactive use. Adjust using the actual key quota and usage.
- RETENTION_DELETE_ENABLED=false. The optional retention profile is dry-run by default and failed outbox records are preserved.
- AI match and innings summaries remain opt-in under the existing quota flags. Factual summaries remain available. Optional production remote process management remains disabled by default.

Use the AI Credits dashboard to set a project-key spending cap within the available wallet balance (for example ₹380, preserving ₹50 for investigation). Request limits are not currency limits. The actual provider token usage and fees must be monitored; factual fallback will be visible if the provider is unavailable or budget is exhausted. No real paid calls were made in this verification.

## Bring up on an Azure VM with Docker Compose

From the downloaded repository root, with the private env file already filled in:

```bash
docker compose --env-file "$HOME/.config/krikbuzz/deploy.env" -f compose.deploy.yml config --quiet
docker compose --env-file "$HOME/.config/krikbuzz/deploy.env" -f compose.deploy.yml up -d --build
docker compose --env-file "$HOME/.config/krikbuzz/deploy.env" -f compose.deploy.yml ps
curl --fail http://127.0.0.1:8080/api/ready
```

The API and PostgreSQL are internal. The fan web and admin web bind to 127.0.0.1:8080 and 127.0.0.1:8081 respectively. Configure host nginx HTTPS using the templates under infra, restrict admin access using a VPN/IP allowlist, and expose only necessary ports. Create the administrator using `server/src/admin/create-admin.js` in the API container with ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD supplied privately. Do not put administrator credentials in shell history.

For real-provider verification, do the bounded four-request smoke test after setting the private AI environment and explicitly enabling CONFIRM_BILLABLE_AI_TEST=yes. The AI health button in the admin also makes a small budgeted provider request. Review exact usage in the AI Credits dashboard. Confirm scoring, live updates, predictions, history, chat, Ask, scoring isolation and AI source labels before submitting.

## Local verification and remaining work

- 35 fresh PostgreSQL migrations successfully applied, including the four reordered migrations.
- Generated Prisma client and installed the locked dependencies.
- 71 focused backend tests passed with zero failures or skips, including the added second-request reservation check.
- Production-mode API, Redis, PostgreSQL, fictional seed (10 teams / 180 players), simulator and AI worker smoke passed with three observed deliveries at roughly five-second intervals. AI transport was mocked, using no real provider credentials or wallet credit.
- Fan and admin production builds and static deployment checks passed. The isolated health probe correctly returned AICredits and made one budgeted mocked request for two concurrent checks.
- Actual Azure deployment, TLS, hosted load, device push, real-provider latency/quality and budget coverage are still to be checked. Full fluent Hindi review, production remote worker management and team/player editing remain optional future work for this deadline.

## Multi-platform alternative

See [MULTIPLATFORM_DEPLOYMENT.md](MULTIPLATFORM_DEPLOYMENT.md) for Vercel/Voroa/Railway/Aiven deployment. The new runtime defaults use 2500 ms and zero additional match gap; the previous five-second local smoke remains historical. Real hosted cadence and AI coverage are still unverified.
