# Operations, monitoring and recovery runbook

**Status:** A local disposable PostgreSQL dump/restore drill and query smoke passed. The hosting platform, managed backups, encryption, external alerts, production restore and failover have not been configured or tested. This is a preparation guide, not an operating service.

## Service topology and first checks

The ingress serves the built PWA and forwards `/api` and `/ws` to the API/hub. Run and supervise PostgreSQL, Redis, API, the simulator, outbox dispatcher, AI commentary worker, and optionally the push worker separately. Only one simulator may hold the match advisory lock. The API `GET /api/health` is liveness only; `GET /api/ready` also checks PostgreSQL and Redis, not simulator/AI/push health. The authenticated admin status is an observation, not a guarantee. Restrict access to the admin screen, metrics, logs, databases and secret stores.

From an authorized database monitoring host, use a **read-only** PostgreSQL user and a protected credential mechanism such as `PGPASSFILE` or a managed identity; do not paste credentials into command history or logs. Set PostgreSQL client environment variables appropriate for the environment, then run:

```sh
psql -X -v ON_ERROR_STOP=1 -f scripts/ops-health.sql
```

The script reports last ball time and sequence vs persisted maximum, pending outbox counts/ages by type, recent AI/fallback coverage and push queue counts. It intentionally avoids account data, subscription endpoints and tokens. It reads recent and pending records and may become expensive on large datasets: inspect plans, indexes and polling frequency before production. Inspect the report's timestamp and monitor UTC clock synchronization. Count equality/max sequence alone does **not** prove there are no gaps; verify ordered replay separately. AI/fallback counts in an hour are not complete lifetime coverage.

Create independent external alerts for:

- Public HTTPS health/readiness, WebSocket connection and end-to-end synthetic delivery. Alert if a live match's last-ball age repeatedly exceeds the expected cadence plus an empirically measured tolerance; don't page on a single transient poll. Test the actual requirement separately: every ball to 50 clients within one second.
- Simulator leader/heartbeat and process restarts; outbox pending age and failures; database/Redis availability, connection saturation, memory, disk capacity and replication/WAL archiving health.
- `COMMENTARY_REQUESTED` age, AI success coverage versus ball count, provider error rate, spend/quota and worker absence. A fallback line keeps the UI usable but is **not** the required AI-generated line.
- Push backlog/failures and worker absence if push is enabled; push is optional and best effort.
- Backup completion, off-host encrypted copy, restore drill recency, certificate expiration, host capacity and logs. Tune alert thresholds to real latency and operational capacity. Never log passwords, JWTs, subscription endpoints, push auth secrets or provider keys.

If the simulator is down, inspect DB/Redis, service logs, advisory-lock ownership and admin heartbeat before starting another. Use the service manager to restart the supervised simulator; admin ensure is only a recovery aid. If Redis is unavailable, rate-limited operations fail closed and score delivery may lag until reconciliation. Do not disable moderation to restore chat. If AI is down, queue jobs and alert; use bounded recovery from `DEPLOYMENT.md` only after provider quota and backlog strategy are verified. If push is down, wicket events older than two minutes expire instead of being sent late.

## Backup policy to implement

Use platform-managed encrypted PostgreSQL backups **plus WAL archiving/PITR**, independent off-host copies, separate encryption keys, least-privilege access, retention/deletion policy and restore drills. Select measurable recovery-point and recovery-time objectives with the operator; a periodic logical dump alone cannot ensure zero data loss. Encrypt backups containing fan accounts, chat and push secrets before leaving the trusted host. Protect encryption keys separately and audit restore access. Verify backups automatically and test recovery on isolated infrastructure, not against the live database.

For a controlled **logical** backup on an authorized host, first configure `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` and `PGPASSFILE` without placing secrets in arguments. `PGDATABASE` must be a plain libpq database name or URI without Prisma's `?schema=public`. Use a PostgreSQL client version compatible with the server. Example, assuming `age` is installed and a verified recipient is set in `BACKUP_RECIPIENT`:

```sh
set -euo pipefail
umask 077
mkdir -p "$BACKUP_DIR"
tmp=$(mktemp "$BACKUP_DIR/.krikbuzz.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
pg_dump --format=custom --no-owner --no-privileges "$PGDATABASE" | age -r "$BACKUP_RECIPIENT" > "$tmp"
mv "$tmp" "$BACKUP_DIR/krikbuzz-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
trap - EXIT
```

The `age`/encryption, upload, key management and retention examples are **not** verified in this workspace. Verify successful encrypted uploads and decryptability on the chosen host. A logical dump is transaction-consistent, but excludes some cluster-wide roles/settings and cannot provide point-in-time recovery by itself. Back up infrastructure configuration, secrets recovery procedures and retained WAL separately.

## Isolated restore drill

Never restore over a live database. Provision a **new, isolated empty** PostgreSQL instance/database with appropriate roles and no inbound application traffic. Keep the simulator, API and all workers stopped. Decrypt a copy into protected temporary storage, set `PGDATABASE` to the isolated database (not a production database), and use `pg_restore --exit-on-error --no-owner --no-privileges --dbname="$PGDATABASE" path/to/decrypted.dump`. Remove the decrypted file securely according to the host's storage policy. Verify migration status, schema constraints, representative non-sensitive record counts, data consistency, demo sequence and replay, plus application flows using isolated Redis and **disabled push/AI** to avoid messages or external charges. Do not share production data from the restored copy. Record drill time and result and destroy the isolated copy according to policy.

The workspace drill dumped and restored a disposable local test database to a newly created local database, compared counts in five tables and ran rollback-only schema smoke; it did not test encryption, WAL/PITR, remote backups, production identities, automatic failover or recovery time objectives.

**Sequence warning:** restoring a backup that lacks committed balls loses those events and can rewind `last_seq`; clients may already have seen higher cursors. Never simply start a simulator from a stale restore and claim the sequence never reset. Recover committed WAL/the latest durable log wherever possible, stop writers and treat unrecoverable data loss as an incident requiring an explicit reconciliation plan. Artificially increasing the sequence creates replay gaps and is not a valid repair. Document any loss and re-run replay acceptance before resuming service.

### Simulator shutdown and recovery limits
A graceful simulator stop waits for the active delivery tick before releasing its leadership connection; no new tick is scheduled while stopping. The manager allows 15 seconds before force-killing a child, and the API has a 20-second shutdown hard limit. Configure an external supervisor with sufficient grace and independent restart/health monitoring; grace cannot guarantee completion during a hung network/database. The untested Compose template uses 20 seconds for the simulator and 25 seconds for the API. Only a local proxy-induced connection cut and manually restarted worker have been tested; actual database/Redis server outage, automatic supervisor recovery and hosted failover still require staging validation. Do not disable existing backups or assume these tests protect against data loss.

### Admin overview and avatar audit
`/api/admin/overview`, `/api/admin/teams/:id/players`, `/api/admin/avatars` and `/api/admin/audit` require an active administrator bearer token. The overview provides bounded team/roster listings, pending outbox counts, whole-database size where accessible and a provider **configuration** indicator, not a provider health check. Treat database size and queue counts as point-in-time observations, not alerts or proof of delivery. Profile query cost and permissions in staging before production.

Avatar removal is a manual admin action. It requires the current avatar version and a short reason, locks and revalidates the actor and target, and atomically writes an append-only audit record. A changed or already-removed image yields 409; refresh and review the new version before acting. Removal does not stop the owner re-uploading or erase existing copies/backups. Audit records include administrator/user IDs and reasons: restrict access, avoid putting sensitive personal information into reasons, and define retention/backup policies. The built-in audit endpoint shows only the most recent 50 entries and is not a reporting queue, SIEM or comprehensive compliance system. Automatic image moderation and user reports do not exist, and uploads remain disabled by default.

### Visual consumer
The optional visual consumer is separate from the simulator. If `VISUAL_SIMULATION_ENABLED=true`, run the Compose `visuals` profile and monitor pending `VISUAL_REQUESTED` events, oldest age, and events with `last_error_code='VISUAL_FAILED'`. A failure after five attempts is marked dispatched with that error and is not an available visual. Review and replay only through an approved operational procedure. The simulator no longer generates or stores the optional visual within the scoring transaction; creation of its small outbox request is still part of that transaction. Turning the feature off stops new requests, not pending jobs or already stored visuals. No automatic data deletion is configured by default.
