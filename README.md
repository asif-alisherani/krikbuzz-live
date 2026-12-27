# Krikbuzz Live — development workspace

This is a **batch 1–15 development build**, not the competition-complete app. The existing visual prototype remains separate at `../krikbuzz/`. This workspace contains a React/Vite shell, an Express API, PostgreSQL/Redis Compose services, the reviewed Prisma schema and forward migrations, and unit, HTTP and PostgreSQL/Redis integration tests.

## Implemented in batch 1
- React mobile-first shell based on the approved palette, animated background and bottom navigation, showing real match API loading/empty/error states. Nonexistent features are explicitly disabled.
- `/api/health`, `/api/ready`, `/api/auth/signup`, `/api/auth/login`, and an initial `/api/matches` read.
- Fan-only signup, bcrypt password hashes, short-lived JWTs, schema validation and shared Redis IP-based auth rate limiting. Auth endpoints fail closed if Redis is unavailable.
- Ordered DB migrations, seed and smoke SQL copied from the reviewed database package. The migration adds `overs.match_id`; all new over inserts must provide it.

## Implemented in batch 2
- Pure, unit-tested scoring reducer for legal balls, wides, no-balls, wickets, completed/void overs, prediction bucket points and chase results. It is now wired to the persistent simulator in batch 4.
- Responsive frosted login/registration dialog connected to the real auth endpoints; input validation, errors, guest close and in-memory session. Initial browser tests used mocks; later batches also verified local PostgreSQL/Redis signup and login.

## Implemented in batch 3
- Public match snapshot endpoint with score + sequence watermark from a consistent PostgreSQL transaction, and ball history endpoint with cursor validation and increasing sequence order.
- Applied both Prisma migrations, seeded twice and ran the SQL smoke test against an isolated **real PostgreSQL 17.9** instance. Tested snapshot and replay against persisted fixture balls.
- Verified signup/login through the frontend, API, real local PostgreSQL and Redis. These are development-only sandbox services, not a hosted deployment.

## Not implemented yet
Production deployment, comprehensive accessibility validation, real-provider AI validation and hosted load testing remain future work. Basic admin simulator management is implemented locally. Auth-protected fan prediction/chat routes and local live/replay exist. No backend, DB or real match is bundled/running merely by opening the frontend. This is not a production release.

## Local setup
Requirements: Node 20+, npm, Docker Compose and a PostgreSQL client for seed/smoke.

1. `cp .env.example .env` and replace `JWT_SECRET` with a securely generated random value of at least 32 characters. Compose passwords are development-only.
2. `docker compose up -d` (publishes PostgreSQL/Redis only on localhost).
3. `npm install` then `npm run db:generate` and `npm run db:deploy` from the repository root. The root deployment script loads root `.env` using Node’s `--env-file`.
4. `psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f server/sql/demo_seed.sql` after setting `PSQL_URL` to the PostgreSQL URL **without** Prisma’s `?schema=public` query parameter; `.env` is not automatically read by `psql`.
5. In separate terminals: `npm run dev:server` and `npm run dev:client`. Vite proxies browser-facing `/api` and `/ws` to the backend; browsers never connect to backend localhost directly.
6. `npm test` and `npm run build`. For disposable databases only, run `psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f server/sql/schema_smoke.sql`.

The initial seed creates teams and a scheduled demo match but no active innings or balls. The simulator creates those when it starts.

## Configuration and security
- `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `PORT`, `APP_ORIGIN` are documented in `.env.example`. Server should be launched from the repo root so `dotenv` reads root `.env`.
- `APP_ORIGIN` must equal the actual frontend origin in a split-origin setup. For a same-origin deployment, review CORS/CSRF and the reverse-proxy config. When hosted behind a trusted proxy, explicitly configure Express `trust proxy` to the correct trusted hops; do not blindly trust all forwarded headers, since the rate limiter uses `req.ip`.
- IP-based throttling is a basic first defense. Account-based brute-force defenses, registration abuse controls, token revocation policy, protected-route authorization, dependency audits and end-to-end security tests remain to be implemented.
- Run migrations in order; never replace SQL-only constraints with `prisma db push` or modify an applied migration. Back up existing databases and resolve any invalid cross-match prediction pointer before upgrade.

## Project plan
See `docs/DEVELOPMENT_PLAN.md` and `docs/BACKEND_DECISIONS.md`. Future work proceeds in batches: ordered WebSocket replay/outbox; predictions and rankings; moderated chat; AI; admin, integration, deployment and load testing. Batch boundaries may change based on testing.

## Batch 1 validation and known dependency risk

- Six HTTP tests passed with injected fake database/Redis dependencies; these do not establish real PostgreSQL/Redis integration or protected-route security.
- React production build passed. UI was checked in a browser at 320, 768 and 1440 px; the API-unavailable state is expected when backend services are not running.
- Prisma Client generation passed. Real database and Redis tests were completed in batch 3; Compose has not been tested here.
- `npm audit` currently reports zero known advisories after scoped overrides of Prisma 6.19 config dependencies. The overrides include a major-version transitive dependency outside Prisma’s declared exact versions; they are an interim, not upstream-supported, combination. See `docs/DEPENDENCY_ASSESSMENT.md`; tests and a clean audit do not substitute for a security review.

## Batch 2 validation and blockers

- Thirteen unit/HTTP tests passed (including seven scoring tests); frontend production build passed. Mobile and desktop auth dialog signup/error/success interactions were tested with mocked HTTP responses.
- At the end of batch 2, real PostgreSQL/Redis integration was not yet verified. Batch 3 subsequently used isolated locally installed test binaries to verify migrations, seed and signup/login. Docker Compose itself has not been verified in this sandbox.
- The scorer covers the documented simplified delivery rules only; see batch 4 for the simulator. Client auth is stored only in memory and is not yet attached to protected requests.

## Batch 3 tests and environment

The PostgreSQL integration test in `server/tests/postgres.integration.test.js` is opt-in via `TEST_DATABASE_URL`; use a **disposable, already migrated and seeded** database. It inserts append-only fixture deliveries and deliberately does not delete them. Example: `TEST_DATABASE_URL="$DATABASE_URL" npm test` (never point it at production). With the flag, 15 tests passed, including real PostgreSQL snapshot/replay. Without it the integration test is skipped. Real local Redis also served the auth limiter during a browser signup/login test.

The sandbox PostgreSQL/Redis processes are local test services, not a production deployment; their data/services may not survive a workspace restore. They use development-only settings and must never be exposed publicly. The simulator, WebSocket hub and ball outbox dispatcher now run as separate development processes. The original UI prototype remains separate.

## Batch 4 — persistent simulator (development)

A separate simulator process holds a PostgreSQL advisory lock for the seeded `demo` match and commits deliveries transactionally to PostgreSQL. It uses the reducer, target 2.5-second cadence, persistent match sequence, score projections, player stats, innings/cycle transition, prediction settlement/void and separate outbox intents. The React home screen now consumes WebSocket delivery events; see batch 5.

To run locally after database migration/seed, start `npm run dev:server`, `npm run dev:client`, and in a third terminal `npm run dev:simulator` from the repository root. Add `DEMO_TICK_MS=2500` to `.env` if desired. Each of these is a separate process; start only one simulator per match. A dedicated PostgreSQL session advisory lock rejects duplicate leaders. The application DB still uses the Prisma connection pool. Normal tick guard and match row locks also prevent duplicate commits. On leadership loss, the worker exits for a supervisor to restart it.

PostgreSQL integration tests cover a two-innings cycle, prediction settlement, extras, a void partial chase over and competing transactional ticks. They require `TEST_DATABASE_URL` pointing at an isolated disposable migrated/seeded DB. **Do not point these tests at the normal development or production DB**: fixture matches and immutable balls are intentionally retained.

Important limitations: the AI worker exists but is not running without credentials; commentary request outbox rows accumulate until it is configured. The placeholder fallback commentary is not AI-generated and does not satisfy the AI requirement. The prediction API now exists; the advanced admin monitoring remains pending. No hosted latency or throughput claims have been tested. To stop a local simulator use Ctrl+C; the local realtime implementation still requires hosted testing and resilience validation.


## Batch 5 — realtime delivery and replay

- Native WebSocket at `/ws?matchId=demo&since=N` reads the durable ball log in ascending order, uses one serialized pump per socket, deduplicates notifications and checks for gaps. The initial replay completes up to a captured high-water mark before a `ready` event; Redis notifications and periodic DB reconciliation wake the pump afterward. A slow client is closed to reconnect using its last contiguous cursor.
- The ball outbox dispatcher claims rows with leases/claim tokens and `FOR UPDATE SKIP LOCKED`, publishes match notifications to Redis, then marks the claimed event delivered. Publication may repeat after failure; hub wakeups are idempotent and the database remains authoritative. AI commentary intents are processed by a separate optional worker when configured.
- Home loads a consistent match snapshot plus watermark and connects using that cursor. It applies only contiguous ball events, ignores duplicates and reconnects after disconnect. Other screens are still pending.
- Start `npm run dev:server`, `npm run dev:simulator`, `npm run dev:outbox` and `npm run dev:client` after local database/Redis setup. The backend requires `WS_ALLOWED_ORIGINS` (comma-separated actual frontend origins; see `.env.example`) for browser WebSocket upgrades. Non-browser clients without Origin are allowed for contract tests. Production needs a TLS reverse proxy with WebSocket upgrade forwarding and a narrowly scoped origin list.
- With a **disposable** migrated/seeded PostgreSQL database and separate local Redis, set both `TEST_DATABASE_URL` and `TEST_REDIS_URL` before `npm test` to include real database, concurrent simulator and WebSocket/outbox integration tests. These tests persist fixture rows; never run against production or your normal development database. Without the variables those integration tests are skipped.
- A local diagnostic script, `DATABASE_URL=... node scripts/local-ws-smoke.mjs`, connects 50 clients to `demo` and measures four deliveries. One local run received 200/200 messages with ~106 ms p50 and ~174 ms max from database `created_at` to client receipt. This short local smoke test is **not** the official hosted test, is not an exact commit-to-client timestamp measurement and does not establish the 1-second acceptance criterion. Run a longer hosted test with synchronized clocks and full reconnect/loss checks before claiming success.

Remaining high-priority work: live-provider moderation validation, AI per-ball commentary and grounded Ask, admin controls, match-centre screens, hosted resilience/load testing and dependency remediation. AI intent rows will grow until a separate worker exists.


## Batch 6 — predictions and rankings

- `POST /api/matches/:id/predictions` validates bearer tokens and reads the current user role from PostgreSQL; only active fans may submit. The service locks the match and target over in the simulator's lock order and verifies the server-advertised OPEN window, match ownership, innings ordinal, over number and uniqueness. Duplicate, late and stale-target attempts return 409.
- `GET /api/matches/:id/leaderboard` returns cycle-scoped derived scores; `GET /api/matches/:id/my-predictions` provides the latest 100 records for authenticated fans. Both exact and adjacent scoring use the existing simulator settlement. The UI displays within-cycle innings number but sends the match-wide unique ordinal required by the API.
- The responsive Predict and Rankings tabs consume real backend data. The prediction screen prompts guests to sign in, blocks admin participation and offline submission, shows server errors, and refreshes on ball events. Session JWTs remain in memory and are lost on refresh.
- Tested duplicate submissions, role changes, first-ball race, over settlement, history and leaderboard against disposable PostgreSQL, plus actual browser signup/prediction against local development services. 21 automated tests passed with the documented PostgreSQL and Redis variables set. This is not a hosted load or security audit.

Next priorities: validate real AI moderation/commentary and Ask with a live provider, production validation and extended monitoring.


## Batch 7 — realtime moderated fan chat

- `GET /api/matches/:id/chat` returns the 50 latest approved messages in chronological order; public access. `POST` requires an active FAN bearer token, validates 1–300 characters, rate-limits five attempts per ten seconds per user/match via Redis, calls the Gemini moderation adapter, and writes approved messages and outbox events atomically. Admins can read, not send. Abusive content returns HTTP 422, rate limiting 429 with Retry-After, and unavailable/malformed moderation returns 503 without storing or broadcasting the message.
- The outbox dispatcher now publishes approved chat notifications; the native WebSocket hub distributes them to clients subscribed to that match. The Chat tab reloads persisted history on events and reconnect, escapes text by using React text rendering, and preserves a draft when sending fails. Pub/sub chat notifications are at-least-once; clients refetch history, so duplicate wakeups do not duplicate messages.
- To enable actual message submission set `GEMINI_API_KEY` and, optionally, `GEMINI_MODEL` in your private `.env`, then restart the API. Do not put the key in source, the client, screenshots or messages. The server sends chat text to the configured Google Gemini endpoint for moderation; obtain appropriate consent and review privacy/data handling before production. No API key is configured in the shared preview, so send requests intentionally return 503 rather than silently bypassing moderation.
- Moderation and live messaging were tested with real PostgreSQL/Redis and an injected mock moderation provider; response parsing, provider failure and fail-closed behavior were unit-tested. The live Gemini provider, quota, accuracy, privacy configuration and abuse coverage have **not** been validated. Do not claim M5 complete until tested with actual provider credentials and a hosted app.
- With PostgreSQL/Redis test variables configured, 25 tests passed. Tests use disposable DB fixtures. Chat includes latest 50 messages only; older-history pagination, actual provider validation and production operational limits remain work.


## Batch 8 — grounded Ask and commentary worker

- Public `POST /api/matches/:id/ask` validates the question and applies a 15-per-minute Redis IP rate limit. A structured Gemini response classifies only `TOP_SCORER`, `CURRENT_SCORE`, `RUN_RATE`, `WICKETS` or `UNKNOWN`. The server then calculates the answer from a consistent PostgreSQL snapshot; it never accepts model-generated numbers or SQL. Unsupported questions are refused. This first implementation does not answer individual-player, historic-match or over-result queries; those are explicitly classified as unsupported.
- A separate `npm run dev:ai` process claims pending `COMMENTARY_REQUESTED` outbox events with leases and invokes Gemini outside the score transaction. To limit unsupported factual claims, the model selects a neutral lead, a fact-derived outcome and a neutral closing; the server validates all three before composing and labelling the result `AI`. Failed generation retains explicitly labelled fallback commentary and retries with capped backoff. A commentary update is emitted separately over WebSocket after the DB commit. This constrained approach still needs evaluation against the competition's interpretation of AI-generated commentary.
- The Ask screen and the latest-25 commentary screen are connected; commentary labels AI versus fallback. Questions are sent to the configured Gemini service for classification. The score is never blocked by these calls.
- `GEMINI_API_KEY` is required in private `.env` for the API's AI endpoints and to start `npm run dev:ai`; restart the API after changing it. No real provider key is configured in the sandbox. Ask and chat send fail closed with 503, and only factual fallback lines are displayed until a real worker succeeds. Do not share keys in chat or commit them.
- Model and provider behavior, AI line coverage, per-ball throughput, cost, latency and moderation accuracy remain **unverified** with real credentials. A fallback is not AI-generated commentary and does not satisfy M6. At a 2.5-second cadence, one request per ball is up to 34,560 requests/day before other features; validate provider quota and operating costs and monitor pending/failed jobs before deployment. Do not silently discard backlog; decide recovery after an outage explicitly.
- 30 tests passed with real disposable PostgreSQL/Redis and mocked AI calls, including fact-grounded answers, unknown-question refusal, successful commentary persistence/broadcast and failure fallback. These mocks are not a live-provider test.


## Batch 9 — match centre and scorecard

- `GET /api/matches/:id/scorecard` returns a consistent current-cycle snapshot with innings, batting, bowling, extras, fall of wickets, yet-to-bat and the match sequence watermark. Scorecard stats are built from persisted projection rows and immutable deliveries in a repeatable-read transaction.
- The mobile-first match centre has Live, Scorecard and Commentary tabs, current bowler/striker, recent balls, chase target/run rate and innings switching. Tables scroll within their container at narrow widths. It refreshes the scorecard after delivery or commentary events.
- A PostgreSQL integration test verifies batting/bowling figures, extras and wicket fall after simulated deliveries. Tests on the disposable database/Redis passed; frontend checked at 320, 375, 768 and 1440 pixels.
- Known limits: this is a simplified cricket simulator, match result/previous-cycle browsing and full older commentary pagination are not yet implemented, and AI/hosted validation remains outstanding. Admin controls remain separate work.


## Batch 10 — admin simulator control

- `POST /api/matches/demo/simulate` verifies a bearer token and reads the current role from PostgreSQL; only an active ADMIN can invoke it. An existing fresh simulator heartbeat makes the request idempotent. If no heartbeat exists, the API starts a local simulator worker and returns 200 only after observing its short-lived Redis heartbeat; otherwise it returns 503. A dedicated database advisory lock prevents a second worker from becoming leader. Other match IDs are not supported by this controller.
- The worker publishes an expiring heartbeat after healthy database ticks and removes its own heartbeat on graceful shutdown. It continues scoring independently of temporary Redis failure. An admin status endpoint exposes recent heartbeat, last ball time, sequence and pending ball/AI job counts. A heartbeat is an observation, not a guarantee of future uptime.
- The Admin tab is available after admin login and provides status and an ensure-running action. Fan-only endpoints still reject admins, and the backend is authoritative even if UI state is altered.
- Create an admin only through the controlled `npm run admin:create` command after database setup. Set `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` as private environment variables (e.g. prompt with `read -s` rather than typing secrets into shell history); do not commit or share them. The command refuses to promote or overwrite an existing account. Public signup always creates a fan.
- The API can start a worker as a child if the standalone worker is absent; managed children stop during graceful API shutdown. For reliable always-on deployment, run the simulator as a separately supervised service as planned. Review container/process supervision, health monitoring, trust-proxy settings and multi-instance behavior before production.
- Integration tests on disposable PostgreSQL/Redis verified fan rejection, database-backed admin role changes, concurrent idempotent ensure, worker startup and graceful heartbeat cleanup. 32 tests passed with real test services and mocked AI. The admin UI was checked at mobile and desktop widths.


## Batch 11 — security hardening and deployment preparation

- Updated Vite to 6.4.6 and `ws` to 8.23.4, removing the previously reported critical Vite and high WebSocket advisories in the current audit. At that time four high-severity Prisma CLI/config dependency-chain findings remained; batch 15 introduced scoped dependency overrides, subject to the compatibility limitations in `docs/DEPENDENCY_ASSESSMENT.md`. The major Prisma upgrade is not applied.
- Added a fixed-cost dummy password comparison for nonexistent login accounts, rejected the documented JWT placeholder at startup, added an explicit trusted proxy hop setting, and narrowed Vite's preview host allowlist. These are incremental controls, not a completed security audit.
- Added a GitHub Actions test workflow, Docker/Compose/nginx deployment template, deployment runbook, and a configurable 50-client replay/latency harness. Docker, GitHub Actions, TLS and public deployment have not been run in this environment. The template requires an external TLS proxy and correct trusted-real-IP configuration.
- All 32 automated tests passed locally with disposable PostgreSQL/Redis after dependency updates; production frontend build passed. A small 3-client/8-second local harness check with deliberate reconnect passed; it is **not** the hosted 50-client acceptance test. See `docs/DEPLOYMENT.md` for limitations and release gates.


## Batch 12 — commentary recovery and operations

- New commentary failures are retried indefinitely, with exponential delay capped at 60 seconds. Fallback text remains visible and clearly identified until validated provider output succeeds. The worker waits for its in-flight job on graceful shutdown, with a 15-second hard limit; an interrupted lease expires so another worker can reclaim it. Retry does not guarantee timely completion, provider access or sufficient throughput.
- Admin queue status includes pending AI count, oldest pending creation time, and previously exhausted AI jobs. Counts cover all matches, not only the demo. Age and counts are indicators, not provider health or proof of complete AI coverage. Monitor them and alert externally.
- Earlier worker versions permanently exhausted jobs after five failures. An operator can recover only those failed fallback jobs in bounded batches. `AI_REQUEUE_MATCH_ID=demo npm run ai:requeue` is a read-only dry run (requires `DATABASE_URL`); `AI_REQUEUE_MATCH_ID=demo npm run ai:requeue -- --apply` requeues up to 100. Set `AI_REQUEUE_LIMIT` from 1 to 1000 for a different bound. Repeat if needed; do not launch a large backlog against an unverified quota. This resets the jobs' attempt counters and clears the error code. Successful jobs are not requeued; failure audit history is not retained by this tool.
- The provider model is constrained to select components that are assembled into a ball-fact-derived text. This reduces hallucination but does not establish that it meets the competition's interpretation of AI-generated commentary. No real provider key is configured, so quota, behavior, generation coverage and long-run throughput remain unverified. At the 2.5-second target, live coverage alone can require about 34,560 provider requests/day before retries or backlog recovery.
- 34 tests passed using disposable PostgreSQL/Redis and mock providers, including outage recovery and concurrent bounded requeue; frontend build passed. Worker shutdown behavior was implemented but not exercised with an actual Gemini connection.


## Batch 13 — scorecard no-ball correction

- Corrected batting balls faced: a no-ball is counted for the batter, a wide is not; neither counts toward the bowler’s legal-ball total or completion of an over. Batting strike rate now reflects the corrected projection. The top-scorer Ask answer uses the same definition. This project still models simplified cricket and does not implement every dismissal or extra.
- Added forward migration `20261223000000_fix_balls_faced`: it reconstructs existing `balls_faced` projections from immutable balls, rather than incrementing old counts. **Stop all simulator writers and back up the database before applying the migration**; restart with the updated code afterwards. Never modify the original migrations. On large databases plan for migration runtime and table/index load.
- Applied the migration to the disposable test database and local preview database while the simulator was stopped; preview is running again. A rollback-only test deliberately damaged a fixture projection and checked that running the backfill twice reconstructs it without changing runs. This validates the fixture, not a production backup or restore.
- Fresh PostgreSQL migration, two seed runs and schema smoke passed; 35 automated tests passed with real disposable PostgreSQL/Redis and mock AI; frontend build passed. Current production deployment and real AI requirements remain unverified.


## Batch 14 — installable PWA and optional wicket notifications

- Added a production service worker, manifest and install icons. A previously viewed public scorecard can be shown offline with a clear saved/not-live label. Private or authenticated responses are not cached. Offline access depends on prior caching and browser storage.
- Added fan opt-in Web Push for simulated wickets, per-device removal, account-wide pause and a separately supervised push worker. Push subscriptions are restricted to known browser push-service hosts. Fresh wicket events are durably enqueued without blocking the ball feed; stale events are not sent. Push is best-effort and may duplicate or be delayed. Only wicket alerts are implemented.
- Set up unique VAPID credentials and run the push worker to enable real notifications; the preview intentionally has no keys and shows push as unconfigured. The API exposes only the public key. See `docs/PWA_PUSH.md` for setup, privacy, retention and limitations. **Actual browser push delivery, mobile installation, HTTPS deployment and iOS support are not yet verified.** Voice is not implemented.
- Added database migration `20261224000000_push_delivery`. All 38 tests passed locally with PostgreSQL/Redis and mocked providers, including fan auth, subscription ownership, endpoint restrictions, queued delivery, retries, revocation and expired-subscription cleanup. Fresh database migrations, seed and smoke passed. A built-app Chromium offline scorecard/cache test passed. The Prisma advisory status has since changed; see batch 15.


## Batch 15 — transition, security assessment and release readiness

- Fixed the home score display across innings and cycle changes: new balls carry a persisted `inningsComplete` flag, and the UI refreshes the authoritative current snapshot at live transitions and after replay. Sequence guards prevent delayed snapshots or replayed boundary balls from overwriting newer state. Playwright regression covers the transition, delayed response and snapshot-ahead replay cases.
- Scoped npm overrides update Prisma config’s vulnerable `deepmerge-ts` and `effect` dependencies. `npm audit` currently reports zero known advisories. This is **not** an upstream-supported Prisma 6 dependency combination; clean install, Prisma validation/generation, fresh/repeat migrations and integration tests passed locally, but broader production compatibility and a future supported Prisma upgrade still need review. See `docs/DEPENDENCY_ASSESSMENT.md`.
- Added mixed-delivery scoring invariants, inactive-account authorization, dropped/duplicate WebSocket wakeup recovery, untrusted origin rejection, delayed AI non-blocking and bounded/stale push tests. All 44 tests passed locally using disposable PostgreSQL/Redis and mock AI/push providers.
- Reviewed mandatory per-ball AI coverage. The model now selects compositional, independently validated lead/outcome/closing wording from ball facts; the official evaluator’s interpretation of this constrained AI approach, real provider schema, coverage, quota and throughput remain unverified. See `docs/AI_COMPLIANCE_REVIEW.md`.
- Chromium tests covered 320/375/768/1024/1440 layouts, reduced motion, sign-in dialog initial focus, Escape and focus return; the built PWA offline scorecard/cache test passed. This is not comprehensive accessibility or real-device testing.
- Added read-only queue/coverage monitoring SQL and `docs/OPERATIONS.md` with deployment, backup, PITR and recovery guidance. A local disposable PostgreSQL dump/restore drill matched five table counts and passed schema smoke. Remote encrypted backups, production PITR, TLS, Docker and alerts remain untested.
- A separate **local**, same-machine diagnostic ran 50 WebSocket clients for 45 seconds, receiving 900/900 expected messages over 18 balls; five clients disconnected for at least ten balls and caught up. Live samples had p50 71 ms and max 168 ms from the stored transaction timestamp to local receipt. Replay samples are excluded from latency, the timestamp is not an exact commit time, and this is **not** the required hosted evaluator result.

## Phase 2 — work in progress

The current incremental batches add completed-cycle history and protect live chat, commentary and Ask from several cross-cycle races. This is **not** the full Phase 2 implementation: production-ready fictional fixture rollover, public-avatar moderation, a provider gateway and production verification remain outstanding. Fictional fixture rotation is experimental and opt-in; an explicitly labelled fallback may reuse teams when the pool is insufficient. Its limits are documented in `docs/PHASE2_PROGRESS.md`. All additive migrations must be applied before starting the new server. They were tested on fresh and upgraded disposable databases; back up and test your own database before deployment. See [Phase 2 progress and limitations](docs/PHASE2_PROGRESS.md), the [remaining work tracker](docs/REMAINING_WORK.md), and [architecture](ARCHITECTURE.md).

**Experimental fictional simulation:** New fictional fixtures snapshot player styles and use a bounded, synthetic skills/pitch/pressure delivery heuristic. It is not calibrated real-cricket prediction. Old snapshots retain NULL styles and receive a neutral style effect. Apply all migrations before enabling; hosted performance remains unverified. For the complete integration suite, provide separate disposable migrated/seeded `TEST_DATABASE_URL`, `TEST_SIMULATION_DATABASE_URL` and `TEST_CONTINUITY_DATABASE_URL` databases and `TEST_REDIS_URL`. Continuity tests deactivate teams; never point these at production. `node scripts/diagnose-contextual-model.mjs 5000` runs a reproducible synthetic diagnostic.

**Match finalization:** New completed cycles atomically save results, prediction settlement, immutable leaderboard snapshots and ball-anchored lifecycle events. Historical cycles created before migration retain their derived leaderboard; no old events or snapshots are invented. WebSocket ball frames may contain an additive ordered `lifecycle` array; replay uses the normal ball cursor, so previously passed boundaries are available through match history, not replayed separately. A dismissible non-modal live result notice links to history. See `docs/PHASE2_PROGRESS.md` for tested scope and limitations. Apply migrations before running the updated API, simulator or WebSocket service.

Fans can view private completed-match prediction history and completed-match lifetime statistics. Accuracy is exact scored predictions divided by all scored predictions; voids are excluded. Match ranks use finalized snapshots where present and derived legacy standings otherwise. The match archive supports result/match-number filters and highlights from recorded wickets and boundaries only. Live predictions remain in the Predict view. Real-device PWA/push testing, public-avatar moderation and extended admin operations are still outstanding.

**Experimental public avatars:** Uploads default to disabled; set `AVATAR_STORAGE=database` after privacy and abuse review to enable PostgreSQL storage. Only PostgreSQL storage is implemented. Fans can upload JPEG/PNG/WebP (up to 3 MiB), which is decoded, resized and stripped of metadata to a 192×192 WebP. Images are public; users can remove them even after uploads are disabled, but copies/backups may persist. Automatic image moderation and user reporting are not implemented; administrators can manually remove a specific reviewed photo. Do not enable uploads publicly without an abuse/privacy review. See `docs/PHASE2_PROGRESS.md` and the untested physical-device checklist `docs/REAL_DEVICE_CHECKLIST.md`.
