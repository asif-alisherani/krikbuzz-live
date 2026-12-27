# Feature verification and deployment preparation

> Historical snapshot. Current status and defaults are in `REMAINING_WORK.md`; later changes supersede the statements below.

## Local evidence and limits

- Server regression: **73/73 passed** with disposable PostgreSQL/Redis. Targeted avatar, personal history, leaderboard snapshot/legacy aggregation, cursor change detection and filtered history tests passed. Avatar tests exercise default database storage, explicit disabled mode, validation, role changes and rate-limiter failures.
- Client production build passed. Local Chromium PWA test passed offline shell and cached scorecard, with private stats/predictions, admin data, avatars, authenticated public URLs, query-string variants and leaderboards excluded from the service-worker cache. This uses a local test server and mocks some responses; it is not a physical-device test.
- `python scripts/check-deployment.py` statically checked the Compose template, image recipes, nginx proxy and Docker ignore rules. PyYAML is required. Docker and Podman were not installed in the test environment: **no Docker build, Compose run, native sharp container runtime, TLS or backup/restore was tested**.
- `python scripts/staging-smoke.py https://YOUR-STAGING-ORIGIN` performs read-only public checks. HTTPS and an origin-only URL are required; redirects are not followed. Never put credentials in the URL. It does not test push, sign-in, provider health, offline behavior or availability guarantees. A local test-server dry run passed; it used a mocked leaderboard, not a hosted deployment.

## Synthetic benchmark

The final local run used 100 requests at concurrency 10 for each read endpoint and 40 uploads per avatar workload. It added 15 cycles, 60 fans and 900 scored predictions. The reused disposable database held 45 completed cycles, 2,700 frozen snapshot rows, 2,760 predictions and 240 synthetic users at the end. App and HTTP test client ran in the same process; the limiter was mocked. PostgreSQL was local; no external networking, TLS, real Redis limiting, hosted CPU contention or device was included. Results are not production capacity or service-level guarantees.

| Workload | p50 | p95 | Result |
| --- | ---: | ---: | --- |
| Lifetime leaderboard | 41.4 ms | 88.5 ms | 100/100 HTTP 200 |
| Weekly leaderboard | 28.2 ms | 55.8 ms | 100/100 HTTP 200 |
| Archive team/date filter | 41.2 ms | 72.6 ms | 100/100 HTTP 200 |
| Fan history status filter | 60.5 ms | 77.5 ms | 100/100 HTTP 200 |
| Avatar upload, concurrency 2 | 46.7 ms | 68.0 ms | 40/40 HTTP 200 |
| Avatar upload, concurrency 10 | 33.3 ms | 105.8 ms | 4 HTTP 200, 36 HTTP 503 busy |

The upload busy response now includes `Retry-After: 3`; clients should retry later rather than retry in a tight loop. The per-process image transform limit is deliberately two, so high-concurrency rejection is expected, not proof of production throughput. Leaderboard legacy aggregation was revised to filter finalized cycles before grouping instead of aggregating the complete legacy view first. One earlier small run showed lifetime p95 231.5 ms before and 88.5 ms in the final run, but the datasets and execution conditions differed, so this is not a controlled speedup measurement. The leaderboard still computes a fingerprint over all eligible rows for every page; benchmark realistic production volumes before launch and apply appropriate ingress protection. Raw results are in `LOCAL_BENCHMARK_RESULTS.jsonl`, `LOCAL_BENCHMARK_AFTER.jsonl` and `LOCAL_BENCHMARK_FINAL.jsonl`.

To reproduce, provision a **new disposable localhost PostgreSQL database** named `krikbuzz_bench_*`, apply the project migrations and demo seed, and run:

```sh
BENCH_DATABASE_URL='postgresql://USER@127.0.0.1:PORT/krikbuzz_bench_NAME?schema=public' \
BENCH_DISPOSABLE_CONFIRM=yes node scripts/benchmark-features.mjs
```

The program rejects non-local hosts and other database names. It writes synthetic matches, users, predictions and avatars, does not clean up, and subsequent runs accumulate data. Never point it at production or any valuable data; do not paste real credentials into reports. A local database name is only a guard, not proof that data is disposable.

## Remaining external validation

- Follow `REAL_DEVICE_CHECKLIST.md` on actual supported phones and browsers against reviewed HTTPS staging; record installation, denial/grant/revocation, real wicket push delivery/display/click, unsubscribe, offline privacy and service-worker update separately.
- Run Docker image builds and Compose startup on a suitable host; test migrations on disposable fresh and representative upgrade databases, native sharp, worker supervision, TLS/reverse-proxy behavior, secrets, backups and restore. Do not reset an existing deployment.
- Run authorized hosted load tests and verify provider health, quotas, monitoring, recovery and original contest requirements independently. Public avatars are unmoderated, as requested; copies and backups can outlive removal.
