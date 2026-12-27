# Service policy and audit — current behavior

Simulator and the four AI feature policies are enforced by updated **development-mode** processes; outbox and push values remain desired settings only. A policy response is not confirmation of a running process. The dashboard offers simulator pause/resume and AI policy requests only in development mode. See `SIMULATOR_PAUSE_RUNBOOK.md` and `AI_SERVICE_CONTROLS.md`.

## Operating mode

The API resolves mode at startup, not from HTTP. The restrictive `competition` mode is the default and blocks **all** desired-policy writes until the mandatory-service list is confirmed. `development` requires BOTH `NODE_ENV=development` (or `test`) AND `SERVICE_OPERATING_MODE=development` in an authorized isolated environment. Any other values, including `NODE_ENV=production`, resolve to competition. Restart the API to change mode. Never use development settings on production systems. In development, the legacy simulator-start endpoint returns 409 while pause is requested. It is otherwise unchanged and is not an audited supervisor. Workers determine mode at startup; production/competition workers ignore a stored development pause. Future policy-controlled services must also enforce restrictive mode independently.

## API (admin role, same existing authentication)

- `GET /api/admin/service-policies`: mode, seven desired states, versions and `appliedToWorkers:null` (unknown; this response is not a worker acknowledgement). Null means no policy set, **not disabled**. Updated development-mode simulator and AI services enforce their respective policies; outbox and push desired values are not enforced.
- `PUT /api/admin/service-policies/:service`: exact JSON `{ "enabled": false, "expectedVersion": 0, "reason": "Isolated test" }`. Allowed service keys: `simulator`, `commentary`, `ask`, `moderation`, `summary`, `outbox`, `push`. Version must match, reason must be 5–200 characters with no control characters, and requests are rate-limited. A 200 means **only a desired value was recorded**, not that a specific worker has reported the change. Concurrent stale writes return 409.
- `POST /api/admin/simulator/pause` and `POST /api/admin/simulator/resume`: development-only aliases using `{ "expectedVersion": 0, "reason": "Isolated pause test" }`; details and rollout safeguards are in `SIMULATOR_PAUSE_RUNBOOK.md`.
- `GET /api/admin/service-policy-audit`: newest 50 policy attempt records. Restrict access, logs and backup retention; reasons must not contain secrets or personal information.

The policy and successful audit row are committed in one database transaction after rechecking and locking the actor's current active admin role. Authenticated known-account role denials, mode denials, invalid input, rate limits and version conflicts are recorded when the database and authentication limiter are available. Missing, invalid or expired tokens, nonexistent accounts, malformed JSON rejected before the route, and infrastructure failures may have no audit entry. A policy write fails closed if the audit insert fails. Do not claim this records every HTTP attempt: use separate secured access/security logs for that purpose.

The audit table has database triggers rejecting ordinary UPDATE, DELETE and TRUNCATE. This is not tamper-proof against database owners, superusers, disabled triggers, physical access, backup rollback or schema changes. Production least-privilege roles, independent protected audit export, retention and monitoring are still required. Actor UUIDs are retained without a user foreign key so audit history can survive account deletion; apply an approved retention/privacy policy.

## Migration and verification

Migration `20270116000000_service_policy_audit` is additive and seeds seven null policy rows. Back up and rehearse against authorized staging before migrating any existing database. Never point tests at production or valuable data. The integration test performs schema DDL, deliberately injects audit failure and mutates policy rows; use a dedicated disposable migrated `TEST_POLICY_DATABASE_URL` database, not the main or shared test database. The CI workflow provisions that separate database. Inspect `docs/ADMIN_SERVICE_BATCHES.md` for remaining batches and evidence.
