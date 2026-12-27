# Deployment template and release gate

**Current contest deployment authority:** see `AZURE_CONTEST_RUNBOOK.md` and the PASS/FAIL/BLOCKED/DEFERRED ledger at the top of `REMAINING_WORK.md`. Older sections below are historical guidance and are superseded where they differ, especially trusted-proxy topology.

**Not yet deployed or Docker-tested.** This template is a starting point, not a validated production deployment. The current sandbox does not provide Docker, so image builds, Compose startup, TLS, restore, hosted load and real AI provider behavior still need verification.

## Topology

A host-level HTTPS reverse proxy terminates TLS and forwards to `127.0.0.1:8080`. The Compose `web` container serves the built React client and routes `/api/` and `/ws` to the unexposed API container. PostgreSQL, Redis, API, simulator, outbox and the separately enabled AI worker share a private Compose network; none of them are published as host ports. The migration and seed jobs must complete successfully before API/simulator/outbox start. The seed is idempotent for the supplied fixture IDs but may legitimately fail if conflicting team/roster records already exist.

## Before starting

1. Review `docs/DEPENDENCY_ASSESSMENT.md` and the scoped Prisma dependency overrides. The server image currently includes the CLI for migrations. Run `npm audit`, review image contents and perform a security review before release; the current overrides are not an upstream-supported Prisma dependency combination.
2. Copy `infra/deploy.env.example` **outside the repository**, fill strong unique production secrets and `https://` public origins. `DATABASE_URL` must point at Compose host `postgres`, use the same credentials as `POSTGRES_*`, and percent-encode URL-reserved credential characters. Never paste credentials into logs, screenshots or the chat.
3. Configure a real TLS reverse proxy, firewall, domain, certificate renewal and backups. The provided Compose file exposes HTTP only on `127.0.0.1:8080`; it does **not** provide HTTPS by itself.
4. `TRUST_PROXY_HOPS=1` assumes API access is only through the supplied nginx. The host Nginx template overwrites incoming `X-Forwarded-For` with its actual peer address; the inner Nginx forwards that value. This is safe only with loopback-only web exposure and a trusted host/Compose network. Verify spoofing and shared-IP behavior end-to-end; see the Azure runbook. Never blindly trust forwarded headers from the internet.
5. Verify provider key, usage policy, privacy, budget, per-ball quota, throughput and model support. Chat, Ask and commentary will not work as required without a functioning AI provider. A fallback is not AI-generated coverage.

## Candidate Compose flow

Commands assume this repository is the working directory and `/secure/krikbuzz.env` is your private file. Inspect the configuration and logs for secrets before sharing output.

```sh
# Only after explicit authorization, staging isolation and backup/migration review:
export DEPLOY_ENV_FILE=/secure/krikbuzz.env STAGING_ORIGIN=https://YOUR_STAGING_FQDN
CONFIRM_ISOLATED_STAGING_DEPLOY=yes CONFIRM_BACKUP_AND_MIGRATION_PLAN=yes scripts/deploy-isolated-staging.sh
# Only after separate provider model, quota, cost and privacy review:
docker compose --env-file "$DEPLOY_ENV_FILE" -f compose.deploy.yml --profile ai up -d ai
```

The deployment must supervise/restart the independent simulator. The API's admin ensure action is a recovery aid, not a replacement for process supervision. Create a first admin with `docker compose ... run --rm --no-deps` and `node server/src/admin/create-admin.js`, passing `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` via protected environment variables or a secrets manager. The command will not promote an existing fan. Avoid typing passwords into shell history.

The current nginx upstream resolves `api` when nginx starts. After recreating an API container, verify connectivity and restart the web container if necessary; production ingress/discovery should be tested for the chosen runtime. Configure secure, limited access to PostgreSQL and Redis, encrypted traffic where networks require it, log redaction, backups, restore drills, volume monitoring, restarts and rollback procedures.

## Validation gate

- Test migrations against fresh and representative existing DBs; run seed and smoke tests on a disposable DB. Do not run integration fixtures against production.
- Test API contract and permissions through the actual HTTPS origin, WebSocket upgrade, origin restrictions, reconnect/replay and no missing balls.
- Run `scripts/ws-load-test.mjs` only against an authorized endpoint. For example, `CONFIRM_AUTHORIZED_LOAD=yes BASE_URL=https://your-host CLIENTS=50 DURATION_SECONDS=600 node scripts/ws-load-test.mjs`. Defaults disconnect five clients for at least ten new balls, then verify replay. Synchronize server and client clocks. `storedAt` is a transaction timestamp before commit, **not** an exact commit time. Review raw errors, gaps, duplicates, replay, clock skew and all latency samples; the official evaluator is authoritative.
- Verify AI-generated per-ball coverage and quota over a sustained window, grounded Ask, real moderation/422 and fail-closed behavior. Inspect pending and failed jobs; do not silently delete backlog.
- Verify mobile and desktop UX, accessible authentication, error/offline states, source labels, backups/restore and a clean README. Capture real evidence before claiming completion or speed.

CI workflow `.github/workflows/ci.yml` is provided for Node, PostgreSQL and Redis contract/integration tests. It must still be run in the target GitHub repository; local YAML parsing is not proof that CI or Docker succeeds.

## Commentary backlog recovery

New jobs retry indefinitely with capped delay while the worker is running. Inspect the authenticated admin queue counts and oldest pending job age, and set independent alerts; neither count proves full AI coverage. Legacy permanently failed fallback jobs can be inspected with `AI_REQUEUE_MATCH_ID=demo npm run ai:requeue` and requeued with `AI_REQUEUE_MATCH_ID=demo npm run ai:requeue -- --apply` in bounded batches (default 100, max 1000 with `AI_REQUEUE_LIMIT`). Run inside the server environment with the production database configured. Requeue clears attempt/error metadata; preserve an independent audit record if needed. Control quota and cost before recovery and confirm the worker is running; no provider output is fabricated by this command. The worker waits up to 15 seconds during shutdown; an expired job lease allows retry after an ungraceful stop.

## Upgrading to the no-ball projection correction

Back up and test restoration first. Stop **all** simulator instances and any API-owned simulator child before applying migration `20261223000000_fix_balls_faced`; stopping only one replica is insufficient. Its SQL reconstructs batting `balls_faced` from recorded deliveries and assumes those ball records are authoritative. Deploy the updated simulator code together with the migration, then restart and verify scorecards. A rolling deployment mixing old writers and the new backfill can reintroduce incorrect counts. Take account of backfill duration, locks, table size and operational downtime. The local preview migration was tested, but a production migration and restore have not been performed.

Optional PWA and wicket Web Push configuration, privacy, worker deployment and device validation are described in `docs/PWA_PUSH.md`. Neither real push delivery nor the deployment template has been verified in a hosted environment.

For monitoring, backup, PITR and recovery preparation, see `docs/OPERATIONS.md`; the production procedures and alerts have not been verified on a host.

## Experimental fictional fixtures (not Docker-tested)
The Compose template defaults `FICTIONAL_FIXTURES_ENABLED` to `false`. After reviewing backups, migrations and the opt-in limitations, operators can explicitly prepare the pool on a disposable/staging deployment first:

```sh
docker compose --env-file /secure/krikbuzz.env -f compose.deploy.yml --profile fictional run --rm fictional-seed
```

This profile runs the non-overwriting pool seed after migrations; it is not an automatic part of normal startup and does not enable rotation. Set `FICTIONAL_FIXTURES_ENABLED=true` in the protected environment file, then recreate the simulator using Compose so the new environment is loaded. Existing legacy matches transition at a match boundary. **Once a stream has a fictional snapshot, setting the flag back to false does not revert it.** Pool shortage falls back with an explicit label; arbitrary database failures do not. Verify image builds, config rendering, seed behavior, startup, backups and recovery in staging first: Docker was unavailable here and these commands are unverified.

**Shutdown grace:** The template gives the simulator 20 seconds and the API 25 seconds to stop; the simulator waits for an in-flight tick, the API manager waits up to 15 seconds for managed child workers, and the API has a 20-second hard shutdown limit. These template settings have only been structurally checked, not exercised in Docker. External supervisors must be configured separately, and forced termination may still occur if dependencies hang.

**Public avatar uploads:** `AVATAR_STORAGE=database` is the default and stores sanitized avatars in PostgreSQL after migration `20270101000000_fan_avatars`. Photos are public and unmoderated by user request. Owners may replace or delete their photos, but deletion does not erase existing backups. Plan database capacity and backup retention. `AVATAR_STORAGE=disabled` disables new uploads while preserving reads and owner deletion. Docker/native sharp runtime remains unverified here; sharp requires Node 20.9 or newer.

## Local verification aids

See `docs/FEATURE_VERIFICATION.md` for the disposable-data benchmark, static Compose checks and the read-only HTTPS staging smoke script. Static checks and a localhost smoke dry run do not validate Docker or real staging. The avatar processing concurrency guard returns HTTP 503 with `Retry-After: 3` when busy. The public leaderboard computes an all-eligible-rows fingerprint on each page and needs realistic scale testing and ingress protection before production.


## Profile index migration

Migration `20270103000000_profile_indexes` adds player- and team-profile indexes without rewriting rows. The ordinary PostgreSQL `CREATE INDEX` operations can block writes while they build. Back up first, rehearse on representative data, assess build duration and locks, and schedule a suitable maintenance window; do not reset the database. Local fresh and populated disposable migration tests passed, but production and Docker deployments have not been tested.

## Favorites migration

Migration `20270104000000_fan_favorites` adds private fan-team and fan-player follow tables. It was tested on fresh and populated disposable databases, not production. Back up and rehearse migrations and restoration on representative staging data; assess locks and index build time. Do not reset existing data. Restrict access to favorites and database backups as private account data. Following does not grant notification consent.

## Match reactions migration

`20270105000000_match_reactions` adds a fan-to-cycle reaction table. Test migrations and restoration on representative staging data, back up first, and plan capacity and retention for one row per participating fan per match. Public APIs expose totals only, but the database and backups contain user-linked choices; restrict access and establish an appropriate privacy and retention policy. Fans can remove a current reaction or clear all their stored reactions, but no automatic retention job exists; clearing cannot erase backups. Read limits depend on Redis and proxy IP configuration; verify `TRUST_PROXY_HOPS` against the actual trusted proxy topology. Local disposable migrations passed; production is untested.

### Reaction deletion index

Migration `20270106000000_reaction_user_index` adds a user-first index to support deletion of an account’s reactions. Ordinary PostgreSQL `CREATE INDEX` may block writes; back up and rehearse against representative staging data, assess locks and schedule a suitable maintenance window. Tested only on disposable databases, not production.

## Match poll migrations

`20270107000000_match_poll_votes` adds a private fan/cycle vote table and user-first deletion index; `20270108000000_match_poll_ties` extends its choice constraint to support ties. Apply both in order through the normal migration process after backup and representative staging/restore rehearsal. Assess table, index and `ALTER TABLE` locks; no production deployment has been tested. Restrict access to vote records and backups, agree retention and deletion policies, and account for inference from small public aggregates. Verify Redis read/write limits and trusted proxy settings under expected traffic.

## Result push consent migration

`20270109000000_result_push_consent` adds a default-off result-alert preference and consent timestamp. Back up and rehearse migration and restore on staging before applying; deploy compatible API, simulator and push worker together. No production migration or real-device push test has been performed. See `PWA_PUSH.md` for separate consent, stale-event, queue and delivery limitations.

## Completed-match summaries

Migration `20270110000000_match_summaries` adds summary-style and UTC daily-attempt quota tables. A factual completed-match summary works without AI. Optional AI-assisted sentence ordering is disabled by default and is only enabled when `MATCH_SUMMARY_AI_ENABLED=true`, `MATCH_SUMMARY_AI_QUOTA_CONFIRMED=true`, an explicitly configured `GEMINI_MODEL`, and `MATCH_SUMMARY_DAILY_LIMIT` (1–1000) are set on both the simulator and the existing AI worker. Confirm real provider/model access, quotas and cost before setting these flags; they are operator assertions, not verification. The cap covers summary attempts only, not other AI features. See `ENGAGEMENT_IMPLEMENTATION_PLAN.md` for one-attempt, stale-job and fallback semantics. Back up and rehearse migration and restoration; no production migration, provider call or hosted deployment was tested.

### Experimental simulated field visuals
`VISUAL_SIMULATION_ENABLED` defaults to `false` in deployment compose. After applying migrations in a reviewed deployment, set it to `true` on the simulator to persist deterministic synthetic directions and fielder positions for new balls only. This increases database writes and creates fictional visual telemetry; it is not player tracking. Turning it off stops new telemetry but does not delete existing records. Validate performance and reduced-motion behavior in staging before enabling. Existing/legacy balls are not backfilled.

#### Visual worker and retention defaults
Visual generation now runs in the separate Compose `visuals` profile: set `VISUAL_SIMULATION_ENABLED=true` for the simulator and run the `visuals` service as well. Without the worker, requests accumulate and visuals do not appear; scoring continues. Worker failures retry up to five times, then the outbox event records `VISUAL_FAILED` and needs operator review. This isolation does not make the database or transactional outbox optional. Monitor queue age, errors and table growth before staging. The default is off.

Until the operator approves and implements a retention policy, no automatic deletion is configured for match, chat, poll/reaction, push, visual or audit data. This avoids an unreviewed destructive cleanup but is not a legal retention policy; monitor storage and agree deletion, backup handling, privacy and recovery requirements before deployment.


## December 27 remediation
See [REMEDIATION_2026-12-27.md](REMEDIATION_2026-12-27.md) for the shared provider budget and optional separate admin-web profile, including its deny-by-default host HTTPS template. Existing deployment procedures still require authorized staging verification.
