# Repository hardening checkpoint — 27 December 2026

## Changes
- Gemini default is now the previously reported available model gemini-3.5-flash-lite; verify actual account/model availability before enabling. No provider secrets or external requests were used.
- Shared atomic Redis rolling-minute and rolling-24-hour request budget across runtime Ask, moderation, commentary and optional summary. All instances using one project must share Redis, namespace and configured limits. Do not run separate unbudgeted apps against the same provider project. Redis downtime fails closed. Separate smoke scripts are deliberately manual, count against the quota and must not be run during a saturated live workload.
- Defaults mirror the supplied free-tier request limits (15/min, 500/day); reserve 3/min and 100/day for interactive requests. Configure to account-specific verified capacity. This is a request limiter, not a token-per-minute limit, billing limit or official provider quota guarantee. The rolling day is intentionally conservative. Local quota deferrals do not consume job retries; actual provider failure is recorded, retries respect sanitized Retry-After and a shared cooldown; default max attempts is eight, with existing bounded manual requeue for exhausted jobs. All commentary stays factual fallback until valid provider output.
- Production admin static image and optional Compose profile bind to loopback 8081. Host admin HTTPS template contains a deny-by-default operator CIDR example. Replace only with approved operator/VPN ranges and valid certificates. The application continues to enforce ADMIN role. The fan origin still exposes existing JWT-protected APIs/contest routes; this template restricts the admin UI origin, not every API route on the fan origin. If a private API is required, authorize changes to its ingress separately and verify evaluator contract.
- Deployment environment exposes DEMO_TICK_MS without changing the 2500ms default or the simulator's maximum 3000ms safeguard. No match-break change until official wording confirmed.
- Read-only ops-health SQL includes database size, top relations and commentary error breakdown. Do not automatically delete historical data.

## Test evidence
11 targeted AI/moderation unit tests passed, four static deployment safety tests passed, and static deployment checker passed. Added a real Redis integration test (not run here; dependencies and Redis unavailable). Full PostgreSQL suite, Docker build, Nginx runtime, browser test, real provider and Azure verification remain pending. Existing repository test reports remain historical, not new execution evidence.

## Deployment checklist (authorized staging only)
1. Set a supported model and verify capacity in provider dashboard. At 2.5 seconds 34,560 calls/day for commentary alone, far beyond 500/day. The budget prevents overload, not inadequate capacity. Do not claim contest AI coverage when only factual fallback can run.
2. Install dependencies and run full CI with no skips; migrate/seed disposable DB; both application builds.
3. For optional admin hosting, start Compose with the admin profile after authorization: docker compose --env-file /secure/krikbuzz.env -f compose.deploy.yml --profile admin up -d --build. Set DNS, obtain certificate, customize host admin TLS template and validate nginx -t. Test operator allowlist, role rejection, login, refresh, security headers, both origins. Do not expose 8081 or Vite dev server on public interface.
4. Use scripts/ops-health.sql to monitor actual DB/storage and backlog; capacity and retention must be approved. Real age-encrypted off-host backup and isolated restore required.
5. Run hosted 50-client test, restart/replay, continuous cadence, device/PWA/push, real AI, and admin checks; no production supervisor enablement. Exact official contest statement still needed.

## Outstanding and deliberately not changed
- Sustained one-AI-call-per-ball cannot be achieved using stated free quota. Pending jobs stay recoverable rather than silently discarded. Choose adequate inference capacity or approve explicit fallback-only/retention policy; backlog growth is not solved by rate limiting.
- No full Hindi localization, physical device, official contest compliance, production process supervisor, actual Azure provisioning, real backup or hosted load certification.
- No timing/long break change without original statement. Random fixtures and synthetic visuals remain opt-in to preserve existing contest behavior. No credentials were requested or deployed.
