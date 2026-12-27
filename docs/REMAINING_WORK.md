## Independent repository remediation — 27 December 2026
- Implemented shared Redis AI request budget, interactive reserved capacity, provider-status and Retry-After diagnostics, bounded commentary retries, quota deferrals, admin static deployment template and database size/error monitoring.
- See [REMEDIATION_2026-12-27.md](REMEDIATION_2026-12-27.md) for changed defaults, limits, verification scope and staging instructions. No provider, hosted, full database or Docker runtime test was run.
- AI free-tier capacity, approved backlog/retention policy, official contest timing, Azure, real backups, hosted CI/load/device validation, comprehensive Hindi and production worker isolation remain unresolved. Prior checkpoints below remain historical.

## Final project-wide local audit — testing handoff (latest)
- **PASS (local):** Backend 154/154 with zero skips; both builds; 7 client i18n tests; 18 Chromium scripts; dependency audit reported zero vulnerabilities; Prisma validation, static deployment safety, disposable grant and fake-age backup plumbing checks. Real admin keyboard journey passed on a fresh isolated retry at 375/1280. See `FINAL_PROJECT_AUDIT.md` for scope.
- **FAIL / incomplete:** Supplied Compose/web image does not deploy the separate admin frontend. Production isolation/least privilege, comprehensive Hindi and fluent review remain incomplete. A first real-admin run yielded audited UNKNOWN and timed out; retry passed, cause unconfirmed.
- **BLOCKED:** Actual screen readers, physical devices/push, real encrypted off-host restoration, Docker/hosted deployment, Nginx/TLS, Azure, hosted CI, Firefox/WebKit and official contest wording require appropriate environments or authorization.
- **DEFERRED:** Seasons, playoffs, private leagues, fantasy and 3D.

## Latest continuation — identity/startup checks
- **PASS (local):** 154/154 backend regression, zero skips; same-target verification using distinct PostgreSQL test login roles, plus real supervisor/API mismatch startup refusal.
- **FAIL / incomplete:** Distinct login checks do not establish complete worker/supervisor/recovery authorization or separate OS isolation. API startup test initially timed out twice, then passed focused and in the full run; cause unknown. Full/fluent Hindi and real deployment least privilege remain unfinished.
- **BLOCKED:** Hosted CI and Azure, physical devices and assistive technology, genuine encrypted off-host recovery, and official contest rules remain unverified.
- **DEFERRED:** Seasons, playoffs, private leagues, fantasy and 3D.

## Latest continuation (supersedes older status entries)
- **PASS (local, bounded):** 152/152 backend regression, zero skips; updated Hindi/admin mock browser tests at 375/1280; ownership-generation and database-target checks, concurrent audited recovery; admin build and local CI YAML parse. See `LOCAL_HARDENING_RESULTS.md`.
- **FAIL / incomplete:** Full Hindi and fluent review, isolated OS identities, production least-privilege permissions, and protection against nonparticipating workers are not established. The supervisor and recovery are development-only.
- **BLOCKED:** Actual screen readers, physical devices/push, genuine encrypted off-host restore, deployed Azure/Nginx/HTTPS, hosted CI, and official contest requirements need appropriate environments or authorization.
- **DEFERRED:** Seasons, playoffs, private leagues, fantasy and 3D.

## Latest local hardening results (supersedes older checkpoints below)
- **PASS (local, scoped):** Supervisor child lock handshake and authenticated development-only recovery API; isolated backend **149/149**, zero skips. Recovery remains explicitly disabled by default. Focused database grants, local fake-age dump/restore plumbing, real admin keyboard journey and bounded Hindi guards passed; see `LOCAL_HARDENING_RESULTS.md`.
- **FAIL / incomplete:** Full Hindi runtime and admin dynamic content coverage are not established; unknown and user-authored text intentionally remains in its original language. The same-UID supervisor prototype is not independently isolated; advisory locks cannot fence old/nonparticipating workers. The isolated SQL grant template is not configured for deployment or a full service-by-service least-privilege model.
- **BLOCKED:** Genuine encrypted/off-host backup and recovery, real screen readers, physical devices, fluent Hindi review, separate-identity OS testing, hosted staging and official contest rules remain unverified. No paid resources or real provider requests were used. Never deploy the local supervisor prototype in production.

## Admin service Batch 7 — latest local status
- **PASS (bounded local):** Worker request dashboard and bounded audit history; 147/147 isolated backend regression before subsequent audit-listing refinement, followed by focused protected API 2/2. Real local keyboard/browser journey passed at 375/1280 using the real API, local supervisor and outbox worker; mocked-browser cancellation, lost-response and mode checks passed. Admin build and Hindi guard passed.
- **BLOCKED / incomplete:** Batch 6 remains an experimental same-UID development prototype. Hosted staging, official contest requirements, actual assistive-technology and physical-device testing, and comprehensive security acceptance remain unverified. Do not treat local implementation as release acceptance.

## Admin service Batch 6 — latest integration
- **PASS (local development prototype):** Explicitly opt-in API-to-supervisor Unix IPC works across real separate processes. Protected request, mode restrictions, audit, ownership, coordinated-worker shutdown and crash/recovery checks passed locally. Full isolated backend regression **147/147**, zero skipped; real-process startup required a larger test timeout in one slow-filesystem run.
- **FAIL / incomplete:** Same-UID local acknowledgements are not independently isolated security. Old/nonparticipating workers can bypass advisory locks. There is no authenticated operator recovery command or hardened deployment; no claim of production or contest readiness is made.
- **BLOCKED:** Verifying separate OS identities requires suitable OS privileges; hosted and official contest requirements remain unavailable. Controls remain disabled by default and competition/production modes block their activation.

## Admin service Batch 6 — newest focused results
- **PASS (focused local):** Optional coordinating worker locks and an audited recovery transaction were added. Recovery refuses live participating workers and unresolved claims become UNKNOWN atomically with audit. The isolated supervisor/worker focused suite passed **18/18**, after correcting two test-fixture issues; Prisma validation, CI YAML parse and admin build passed.
- **FAIL / incomplete:** Coordination is opt-in and cannot fence old or nonparticipating workers. The recovery function relies on a trusted all-workers-coordinated assertion and is not exposed as a remote action. Separate supervisor/worker OS identities, API entrypoint wiring and actual deployment are not verified. A subsequent isolated full backend regression passed 144/144, zero skipped. The controls remain disabled by default.
- **BLOCKED:** Separate-identity testing requires appropriate OS privileges; this sandbox has a single unprivileged identity. Official contest requirements and hosted environment remain unavailable.

## Admin service Batch 6 — current supervisor boundary work
- **PASS (focused prototype only):** Authenticated Unix-socket transport, PostgreSQL advisory ownership and a persistent dirty fence were exercised locally with an injected protected API client and a real outbox child. A SIGKILL test showed a second supervisor refuses takeover after the first dies while a child exists. Worker environment variables are allowlisted. No paid or production resources were touched.
- **FAIL / incomplete:** Same-user processes are not independently isolated; the prototype does not detect independently started workers. API wiring is disabled in the shipped entrypoint. There is no audited, verified orphan-recovery workflow, comprehensive partition/security testing or hosted supervisor. The subsequent isolated full backend regression passed 144/144, zero skipped.
- **BLOCKED:** Separate OS identity/capabilities, deployment hardening and official competition requirements need an appropriate environment and independent verification. Never manually clear a dirty marker without first verifying that all prior children and external workers have stopped.

## Admin service Batches 6–7 — latest progress
- **PASS (focused local):** Draft worker request claim/outcome ledger tests include competing claims, claim-token mismatch, expired requests, revoked administrator and audit-failure rollback; separate executor tests cover claim-before-action, ambiguous outcomes, audit failure and a locally spawned real outbox worker. A fresh 29-migration deployment and a local upgrade succeeded. Mocked admin Chromium checks at 375/1280 include the new policy audit view, cancellation and revoked-access handling.
- **FAIL / incomplete:** No secure supervisor service, authenticated IPC, execution integration or comprehensive worker audit; no worker action dashboard or real-backend end-to-end acceptance. Batch 7 remains in progress. Full 135-test regression predates the latest ledger and dashboard changes; focused tests are not a substitute.
- **BLOCKED:** Real staging/deployment, official competition conditions, physical devices and screen-reader acceptance have not been verified.

## Admin service Batch 6 — in progress
- **PASS (bounded local):** Unintegrated fixed-allowlist primitive and initial durable request/audit transaction. Fresh and representative upgrade migrations succeeded; repeat migration applied nothing. Full isolated backend 135/135 passed; a later expanded focused test confirmed the actual outbox worker drains a blocked in-flight finalization before stopping. Neither component is an independently authorized supervisor or wired to a service or dashboard.
- **FAIL / incomplete:** Outcome audit and full audit coverage, role and IPC authorization at the real boundary, production-mode enforcement, coordination/recovery, push/outbox semantics, real-worker integration and full regression remain to be implemented and tested. See `ADMIN_SERVICE_BATCHES.md` and `SUPERVISOR_DESIGN_DRAFT.md`.
- **BLOCKED:** Official contest restrictions, staging and authorized hosted deployment/security review remain unavailable.

## Admin service Batch 5 — latest local status
- **PASS (local, bounded):** Independent development-only AI policies, policy-safe fallbacks and synthetic in-flight integration; isolated backend 126/126 (before subsequent response-field change), focused policy API 2/2 after that change; client 11/11, AI unit 5/5, builds and mocked admin browser checks pass. Tracker: `ADMIN_SERVICE_BATCHES.md`; operational semantics: `AI_SERVICE_CONTROLS.md`.
- **BLOCKED:** Matching updated processes and mode must be deployed; no hosted or real-provider test, live billing verification, device push, real screen reader or official contest verification. A saved desired policy is not proof of worker acknowledgement or provider cancellation.
- **FAIL / remaining:** restricted supervisor, audited allowlisted worker lifecycle actions and integrated staging acceptance are not implemented (batches 6–7). Complete Hindi/accessibility/device and deployment readiness remain unproven as detailed below.

# Contest readiness — current status and evidence

### Separate administration follow-up (latest)
- **PASS (local batch 4):** Development-only audited pause/resume persists simulator policy and coordinates with updated simulator transactions via a PostgreSQL row lock. Isolated backend suite passed 125/125, zero skipped; a subsequent targeted real-process production-mode check also passed. In-flight drain, frozen sequence and predictions, restart while paused, resume, sequence continuity and missing policy were tested locally. Mocked admin UI and builds passed. See `ADMIN_SERVICE_BATCHES.md` and `SIMULATOR_PAUSE_RUNBOOK.md`.
- **BLOCKED / NOT STARTED:** Real hosting, official contest requirements, mixed-version/partition handling, restricted supervisor and admin-triggered restart remain unverified. Updated API and all workers must share the same mode/database; older workers bypass the pause lock. Competition workers ignore stored development pause intent. AI policy settings do not yet control AI behavior.







### Downloadable test-build checkpoint
- **PASS (mocked UI journey, Chromium):** `scripts/test-combined-journey-ui.py` follows one signed-in synthetic fan through XP/daily challenges, custom poll voting, recorded named partnerships and player/team profiles. Its HTTP and WebSocket are mocked: it is not a real backend end-to-end journey. The scoped Hindi accessibility/validation test also passed again in Chromium at 375px and 1280px.
- **BLOCKED (Firefox/WebKit here):** Playwright browser binaries were downloaded, but Firefox and WebKit could not launch because the sandbox lacks OS libraries; no Firefox/WebKit pass is claimed. Both browser test scripts accept `BROWSER=firefox` or `BROWSER=webkit` on a host with Playwright system dependencies installed.
- **BLOCKED (human/device/real combined journey):** A fluent human Hindi review, actual screen readers, physical push delivery and a combined real UI/backend journey need a reviewer/devices and an authorized isolated environment. `docs/ACCEPTANCE_CHECKLIST.md` and `docs/HINDI_VALIDATION_RUNBOOK.md` are provided to record actual results; none are claimed as performed.
- **BLOCKED (official acceptance):** The original contest statement was not supplied, so no complete requirement comparison is possible. Do not infer contest compliance from local tests.

### Latest local regression and native validation checkpoint
- **PASS (local backend suite):** 112/112 tests, zero skipped, using six newly migrated/seeded disposable PostgreSQL databases and an isolated Redis; includes individual integration suites for XP/challenges, polls, partnerships, profiles, push and other features. This is not a single combined cross-feature end-to-end journey and does not establish hosted readiness.
- **PASS (scoped Chromium):** Hindi native browser required, email mismatch, numeric range, input/change clearing, existing and subsequently assigned application custom errors, blocked/accepted actual form submission, and English-language restoration passed at 375px and 1280px. HTTP for the wider accessibility smoke was mocked. Build and the limited static Hindi string guard passed. Other browser engines, rare validation states and unrecognized legacy content remain unverified.
- **BLOCKED (combined journey):** A single real end-to-end journey combining XP, daily challenges, custom polls, named partnerships and richer profiles has not been executed; separate successful integration suites are not a substitute.
- **BLOCKED (human assistive technology, real push, live Hindi AI):** No real screen reader or physical devices are available, and no authorized configured provider/model/quota was available. No actual screen-reader, push-provider/device or live AI tests were run. Follow `HINDI_VALIDATION_RUNBOOK.md` after equipment, staging access and explicit billable-request authorization are supplied. Do not share secrets in chat.

### Hindi audit and remaining external validation (latest checkpoint)
- **PASS (local, bounded):** Localized additional dynamic status, interpolations, errors, scorecard labels and accessible names. A static guard checks raw JSX, literal accessible labels and mapped literal error messages; it does not prove dynamic coverage, linguistic quality or accessibility. Fixed a mobile menu close/reopen race found during keyboard testing. Client build and static guard passed.
- **PASS (local, mocked):** Hindi browser flows tested sign-in including an invalid-password alert, admin operations and roster, home, live scorecard and mocked analytics, predictions, leaderboard, chat, alerts, archive, historical scorecard/commentary/highlights/leaderboard, team/player profiles, account, Ask and mobile navigation at 375/1280px. Keyboard language selection and dialog focus/escape, role names and original-commentary notice were checked with Playwright; no actual screen reader was used. A broader run of all **24** `scripts/test-*.py` scripts passed before the last small translation additions, and focused Hindi/admin/history/analytics regressions passed after. Most UI API calls were mocked. Client/result/ticker tests passed **11/11**.
- **PASS (policy):** Fan messages, custom-poll text, names and unrecognized historical commentary are kept in their original language rather than translated or sent to an external translator. Hindi UI explains this, and unrecognized English commentary receives an original-text notice. Exact known simulator commentary/result templates continue to be translated without inventing facts.
- **BLOCKED (real provider and physical devices):** No authorized staging, device, configured provider/model/quota or screen-reader software was available; no provider requests or physical push tests were performed. `docs/HINDI_VALIDATION_RUNBOOK.md` and guarded `scripts/ai-hindi-classifier-smoke.mjs` describe the required consent, five synthetic provider requests, device checks and limitations. The no-authorization guard and script syntax passed locally. Automated accessibility checks are not screen-reader validation.
- **IN PROGRESS (coverage):** No automated or manual audit establishes that every possible dynamic value, browser-native validation or legacy API message has a Hindi translation. Unknown external text is intentionally retained; do not remove the partial-translation notice or assert complete coverage without reviewing remaining cases and completing real AT/device/provider checks.

### Hindi dynamic-content checkpoint (local; coverage incomplete)
- **PASS (targeted):** Localized common app/server errors and accessibility labels; recorded-result templates, known factual/AI commentary templates, achievement text, statuses, dates, public result-copy/PNG labels and grounded Ask answers. Unknown legacy or user-supplied text is left unchanged, rather than guessed. Match summaries and Ask accept optional `lang=hi`; English remains the default. The existing AI classifier still only selects a permitted intent; responses use database facts and no new AI provider or generated facts were introduced.
- **PASS (local evidence):** 5/5 client notification/result/commentary unit tests; Hindi browser choice, navigation, match question, recorded result, share privacy, summary request and achievements (mocked HTTP); English history, achievements, result-sharing, summary, navigation and responsive checks. Summary and result-share backend tests passed 5/5; broader AI/scorecard tests passed 12/12 before the final Hindi singular grammar adjustment and the focused Ask test passed afterward. Client build passed. Hindi live-model classification and physical notification delivery remain untested.
- **FAIL (completion not established):** Some interpolated UI strings, statuses, validation messages and data from APIs remain English; unknown commentary/result formats, team/player names, custom polls, fan messages and any uncontrolled external text are not translated automatically. A comprehensive inventory and Hindi authenticated/admin, keyboard/screen-reader, error-state and real-device/provider audit are still needed. Do not claim complete Hindi coverage or remove the visible partial-translation notice.

### Hindi remaining-screens checkpoint (local; still incomplete)
- **PASS (targeted):** Added curated Hindi interface copy across home, prediction, rankings, match/scorecard, analytics, profiles, history, account/privacy, chat, admin, match replay and related screens. Dynamic team/player names, fan text, administrator poll text and AI answers are not silently translated. First-use selection and English browser tests coexist: pre-existing English UI scripts now initialize English explicitly.
- **PASS (local browser):** Hindi smoke exercised first-use choice, persistence, desktop home/match/prediction/rankings/account/auth/history/teams/chat/alerts and mobile prediction. Existing navigation, rankings/filter, analytics, innings transition, responsive five-width, avatar, fan history, poll, profile, result alerts, PWA and language checks passed; many use mocked APIs. Notification localization unit/service-worker tests 3/3; client build passed. CI workflow now includes the notification test but hosted CI remains unrun.
- **FAIL:** Full coverage is not yet established. Runtime strings and interpolation (including statuses, some errors, API-generated summaries/commentary/achievements, question answers, result-sharing output, and accessibility labels) can still be English. Localization must preserve facts, privacy, and scoring. More authenticated/admin/Hindi browser tests and exhaustive string/notification accessibility audit are needed. User-entered text and AI-generated text have no automatic translation service; current UI explicitly retains the partial-translation notice. Real-device push remains unverified.

### Hindi localization checkpoint (local; incomplete)
- **PASS (targeted local):** first-use English/Hindi choice and saved preference, `html lang`, localized mobile navigation, alert settings and authentication copy, offline fallback, and Hindi notification text for wicket, result and prediction alerts. A mocked service-worker test covers saved-language selection and legacy payloads; three notification tests and six existing push tests passed. A Chromium smoke verified Hindi choice, persisted language and alert settings. Client build passed.
- **FAIL:** Full Hindi interface remains incomplete: home, match, predictions, scorecard, profiles, admin, history, accessibility labels, dynamic/server messages and other pages need a full string inventory, translation and end-to-end testing. Some server errors and dynamic content still use English; do not claim full coverage. Initial language choice may require browser regression scripts to select English before their existing assertions; full UI regression has not been rerun.
- **BLOCKED:** real browser push providers and physical devices were not tested. Notification language is stored per browser in Cache Storage; unavailable/cleared storage falls back to English. Switching language in one browser does not change other devices. No translated claims are made for fan/admin-authored or AI-generated content.

### Latest feature-work checkpoint (local, not hosted)
- **PASS (targeted local):** avatar database default and integration; virtual XP/UTC challenges; private paginated fan match history; administrator-configured cycle polls with vote privacy and permanent post-first-vote choice lock; recorded non-striker partnerships. A combined six-test targeted run passed with no skips; client production build, four static deployment-safety tests and static deployment check passed. Earlier avatar integration passed 1/1.
- **PASS (migration smoke only):** additive migrations applied to one fresh disposable database and representative upgraded disposable databases. This does not prove production-scale migration behavior.
- **FAIL / incomplete:** complete Hindi UI, initial language flow and localized notifications have not been implemented. Dynamic/admin-provided text remains untranslated. New feature browser/accessibility tests and full backend regression have not been rerun. Profile histories have only been expanded for fans, not fully expanded across all profile types.
- **BLOCKED:** hosted Docker, real devices, Azure, hosted CI, real AI provider and backup/restore checks remain unverified. Avatar photos are public and unmoderated at user request; deleting an avatar does not erase backups.
- XP is virtual and derived, not contest points: 10 XP per scored prediction plus its points, 25 XP per completed daily challenge, 100 XP per level; UTC days. Names are shown for a wicket stand only when both identities were recorded throughout; older records remain unknown. Custom poll text is admin-provided, with one poll per cycle and fan vote removal.


**Overall: BLOCKED for hosted release.** Azure for Students Ubuntu 24.04 / candidate Standard_B2as_v2 is the authorized target, but no VM, HTTPS endpoint, production system or GitHub repository was accessed or provisioned. No paid resources or provider requests were created. `AZURE_CONTEST_RUNBOOK.md` is the current deployment/acceptance guide. Freeze non-essential development. The historical tracker below is retained for context; this ledger supersedes conflicting earlier entries.

**Status meaning:** PASS = stated check passed within its explicitly named scope; FAIL = a check actually failed; BLOCKED = cannot be truthfully verified or completed in the present environment; DEFERRED = deliberately outside the current contest-readiness scope. A local PASS is not a hosted PASS.

| Item | Status | Evidence / remaining gate |
|---|---|---|
| Full original contest statement and acceptance | BLOCKED | Only a conversation-derived partial summary exists in `BACKEND_DECISIONS.md`; the full original and official evaluator are pending. The 3-second cadence and 50-client/1-second targets are reported, not independently verified. |
| Azure VM, capacity, billing and authorized network | BLOCKED | No Azure VM, DNS, network security group, student credit/cost or candidate VM capacity was provisioned or verified. |
| Host preflight in this workspace | FAIL | `scripts/azure-host-preflight.sh` correctly reported Debian 13, no Docker/Compose/Nginx/age/systemd readiness; this is a failure of **this local environment**, not a test of an Azure VM. |
| Docker Compose images and startup on Ubuntu 24.04 | BLOCKED | Docker is unavailable here. Templates, guarded staging deployment script and static checks are prepared; actual builds, sharp, Compose service startup, resource limits and VM sizing require staging. |
| HTTPS, certificate, proxy IP trust and security | BLOCKED | Host Nginx HTTP bootstrap/HTTPS templates and inner trusted-header handling are prepared; `test-deployment-safety.py` and static checker pass. Nginx syntax, TLS issuance/renewal, real-client IP, spoofing, NSG/firewall and untrusted-network isolation are not tested. App/migration currently use the PostgreSQL bootstrap superuser; least-privilege roles remain a release blocker. |
| Fresh database migrations | PASS | `scripts/local-migration-seed-check.sh`: all migrations applied and schema smoke passed on a newly created and deleted local disposable DB. Not a hosted deployment. |
| Populated upgrade migration safety | PASS | The same script seeded a disposable DB through the summary migration, preserved selected counts and a changed team-name sentinel through later migrations, and passed schema smoke. It does not cover every historical version, all data, production volume, lock duration or rollback; representative hosted rehearsal remains BLOCKED. |
| Production demo seed idempotency | PASS | Local fresh DB: repeated `server/sql/demo_seed.sql`, preserving team/player/match counts and an intentionally changed existing team name; `ON CONFLICT (id) DO NOTHING` reviewed. Conflicting unique keys/incorrect preexisting IDs can still fail or be incompatible; real staging/production seed execution remains BLOCKED. |
| Health/readiness | PASS | Local API `/api/ready` responded ready with isolated PostgreSQL/Redis; targeted `app.test.js` health contract passed. This is not hosted, and readiness does not check simulator, outbox, provider or push. |
| Automatic restart and resilience on Azure | BLOCKED | Compose has restart policies and `staging-restart-check.sh` is guarded for authorized isolated fault injection; Docker does not restart a merely unhealthy container. Local proxy-cut/manual restart and worker restart tests passed, but actual Docker automatic restart, host reboot, PostgreSQL/Redis outage and recovery are not tested. |
| Backups and restore locally | PASS | Unencrypted local custom-format `pg_dump`/`pg_restore` to a newly created empty disposable DB preserved selected counts, demo `last_seq`, full ordered demo sequence and schema smoke. Test DBs were removed. |
| Encrypted/off-host backup, WAL/PITR and hosted restore | BLOCKED | Guarded backup and disposable restore scripts prepared; `age` and Docker unavailable here. Encryption, off-host transfer, PITR, retention, RPO/RTO and Azure restore have not been exercised. |
| 50-client WebSocket / ordered reconnect locally | PASS | Isolated localhost test: 50 clients, 30 s, 11 balls, 550 deliveries, 5 reconnected after at least 4 missed balls, zero reported gaps/duplicates; 530 live latency samples p95 204 ms/max 214 ms. Transaction timestamps, not commit timestamps; local sample is not hosted evidence or official evaluation. |
| Hosted 50-client / replay / 1-second target | BLOCKED | `scripts/ws-load-test.mjs` prepared with authorization guard, origin header, sample count, clock-skew/sequence/latency checks; no hosted endpoint or hosted test exists. |
| Simulator cadence locally | PASS | Same 30-second isolated sample: 10 inter-ball transaction-timestamp gaps, max 2,648 ms, none above 3,000 ms. Finite sample, not commit-time/continuous uptime proof. |
| Continuous hosted cadence and uptime | BLOCKED | Must measure on the actual host through normal operation and failures; sample and transaction timestamp cannot prove ongoing <=3s cadence. |
| Prediction isolation / locking locally | PASS | Isolated localhost run with two generated disposable fans passed ownership and duplicate rejection; targeted DB tests covered authorization, locking/settlement and first-ball race. Local test predictions and DB were deleted. |
| Hosted prediction isolation | BLOCKED | Guarded staging test deliberately writes two predictions; requires a specific authorized isolated staging deployment and disposable fans. |
| Actual AI provider availability, moderation, Ask, coverage and cost | BLOCKED | Four-request `scripts/ai-provider-smoke.mjs` requires explicit billable-test consent and protected environment. No provider key, model call, quota, cost dashboard, sustained load or end-to-end AI quality/coverage was tested. Factual fallback is not AI commentary. |
| Observability and external alerts | BLOCKED | Read-only `scripts/acceptance-observability.sql` and `scripts/ops-health.sql` prepared and locally parsed/executed; no real-host metrics, off-host alerts, log protection, provider budget alert or failover is configured. |
| GitHub hosted CI | BLOCKED | `.github/workflows/ci.yml` defines separate test DBs, zero-skip check, migration/seed check and browser/PWA checks; YAML parsed locally. No GitHub repository access or hosted workflow execution has been authorized. Last pre-audit local full regression was 106/106; current focused DB/Redis regression passed 15/15 with zero skips. |
| Deployment/backup script safety guards | PASS | Shell syntax and explicit-consent refusal tested locally; `scripts/test-deployment-safety.py` passed 4 static tests. These checks do not prove scripts or Docker/TLS work on Ubuntu/Azure. |
| Avatar uploads | PASS (local) / BLOCKED (hosted) | Database storage defaults on; local integration passed. Public, unmoderated by user choice; backups retain deleted photos until expiry. Docker/device unverified. |
| Hindi interface and notification localization | BLOCKED / IN PROGRESS | Static-string guard and targeted Hindi keyboard/admin/profile/archive tests pass locally; user-authored and unknown legacy text deliberately remains original with a notice. Full dynamic-language coverage and real screen-reader, push-device and provider verification remain unproven. |
| XP and daily challenges, custom polls, partnership names and richer fan history | FAIL (in progress) | Initial code and targeted local tests exist; complete regression, browser testing, migration verification and coverage remain outstanding. |
| Push and synthetic visuals | BLOCKED | Push profile and optional visuals not hosted or tested on physical devices; visuals default off. |

---

# Krikbuzz Live — remaining work and batch tracker

**Status:** Phase 2 is in progress. Prioritize contest-critical reliability over optional enhancements. Do not treat unchecked items as implemented or verified. See `PHASE2_PROGRESS.md` for the earlier audit and test evidence. Each batch needs migrations that preserve existing records, tests on disposable services, documentation, and regression checks before it is marked complete.

## Batch 1 — existing match foundation
- [x] Add completed-cycle read-only history endpoints and a basic responsive history screen.
- [x] Scope live chat and commentary to the active cycle; guard delayed chat moderation and Ask classification against cycle changes.
- [x] Add cycle metadata to WebSocket balls and test one local replay across a match boundary.
- [x] Persist and replay ball-anchored match/innings lifecycle events; show a dismissible result notice with a link to history.
- [ ] Continue testing reconnect and delayed-event races, including process/database failures at each transition.
- [x] Finalize and persist new match leaderboards transactionally; older completed cycles remain derived.
- [x] Add paginated private completed-match prediction history, per-match ranks, result/match-number archive filters and recorded wicket/boundary highlights.
- [ ] Add richer personal filters and match metadata; validate history performance at production scale.

## Batch 2 — persistent fictional squads (completed; experimental simulator integration)
- [x] Add backward-compatible team and player metadata and idempotently seed 10 original fictional teams and 180 stable players, preserving the two legacy demo squads and existing records.
- [x] Add original team badge assets and non-photographic default player avatar.
- [x] Validate squad composition, stable identities, constraints, repeatable seeding and legacy-row preservation on disposable PostgreSQL.
- [x] Keep the existing simulator on legacy squads until lineup snapshots and fixture generation are implemented and tested. Seeding the pool does not switch live matches.

## Batch 3 — fixture generation and immutable lineups (experimental integration)
- [x] Add cycle-owned team, venue, pitch, toss and immutable playing XI snapshot tables with ownership constraints; leave legacy cycles untouched.
- [x] Implement and test a standalone planner that selects two distinct eligible teams without repeating the previous pairing and chooses balanced XIs, captain, vice-captain and five bowling options.
- [x] Test transactional fixture snapshot creation, duplicate writers, immutability and non-repeating saved pairings on a disposable database.
- [x] Integrate planner and snapshot-based scorecards behind an opt-in flag; test a complete five-over match, a legacy-to-fictional rollover, immutable history, a restart-equivalent flag change and never-reset sequence on disposable PostgreSQL.
- [x] Add labelled continuity fallback when the fictional pool is unavailable and resume normal rotation after recovery; test this and a real local worker startup against a disposable database.
- [x] Test one actual abrupt local worker restart during a fictional match, with persistent snapshots and sequence.
- [x] Test a brief local worker PostgreSQL connection cut/manual restart and a forced next-fixture exception with atomic boundary rollback.
- [ ] Test actual database/Redis server failures, automatic supervisor recovery, crash-at-commit transitions, remote-database latency, prolonged outage/recovery and hosted cadence before enabling this mode in production.

## Batch 4 — cricket simulation and match lifecycle
- [x] Add bounded, tested skill/pressure/pitch-influenced outcomes for fictional snapshots; the heuristic is uncalibrated.
- [ ] Enforce one over per bowler in five-over matches; test all-outs, extras, chase, ties and transition cadence.
- [x] Finalize match result, prediction state and rankings transactionally; add durable lifecycle events and a dismissible result notice. This is a non-modal notice, not a result overlay.

## Batch 5 — realtime, history and isolation completion
- [x] Test 50 local clients and replay/reconnect across a fictional match boundary.
- [ ] Verify hosted 50-client load, slow consumers, sustained throughput and late-event races.
- [x] Add highlights and paginated personal completed-match predictions with points and ranks.
- [x] Add archive team/date filters and personal status/match filters with result metadata.
- [ ] Cover all match-specific stale-response paths and validate archives at production scale.
- [ ] Add safe chat retention and comprehensive client-side stale-response tests.

## Batch 6 — AI reliability and contest compliance
- [ ] Implement configurable provider gateway, timeouts, jitter/backoff, rate/concurrency limits, circuit breaker, fallback, deduplication and observability.
- [ ] Measure sustainable inference throughput and cost; prove genuine grounded AI commentary and moderation/Ask behavior without blocking simulation. Factual fallback must stay labelled.

## Batch 7 — profiles and fan statistics
- [x] Implement fan-only validated, resized avatar upload/replace/remove with PostgreSQL or disabled mode, public-photo warning and local tests. Uploads now default to database mode; disabled remains an explicit override.
- [x] Add version-checked manual administrator avatar removal with an audit trail.
- [ ] Assess production-scale storage, privacy and abuse handling; external storage is not implemented. Image moderation and reporting are not requested.
- [x] Add fan-only completed-match points, scored/exact/void counts, exact accuracy, best match rank and personal historical ranks.
- [x] Add weekly and lifetime virtual-points global leaderboards.
- [ ] Expand lifetime metrics, profile presentation and accessible fan/admin views.

## Batch 8 — admin, operations and deployment
- [x] Add admin fixture/roster/queue/database-size visibility, clearly labelled provider configuration status, and audited version-checked avatar removal.
- [ ] Add true provider health checks, monitoring/alerts, richer roster/fixture controls and a user-reporting workflow; validate performance and admin access in staging.
- [ ] Measure storage, retention and recovery; test migrations, backups, actual database/Redis server and process interruptions, automatic recovery and outbox cleanup. A local proxy connection cut and manual worker restart passed; this is not a server-outage test.
- [ ] Validate Docker and select Azure architecture; configure security, HTTPS, health checks and monitoring.
- [ ] Verify hosted 50-client latency, uptime through the required date, real AI and full contest API contract.

## Batch 9 — optional competition enhancements, only after core stability
- [x] Add live and historical recorded runs-per-over chart and accessible table.
- [x] Add recorded cumulative innings comparison and descriptive completed-over momentum.
- [x] Add an explicitly experimental live simulated win estimate for five-over matches.
- [x] Add recorded wicket-to-wicket team partnership totals, without inventing batter pairs.
- [x] Add a bounded retrospective diagnostic for recorded simulated matches, with explicit bias and data-integrity checks.
- [ ] Establish representative held-out simulated fidelity evaluation and hosted capacity; named batter-pair partnerships require persisted player-pair data. Historical probability replay is implemented and explicitly retrospective.
- [x] Add a symbolic 2D ground with recorded-delivery event markers and reduced-motion support.
- [x] Persist optional synthetic shot directions and fielder positions for new balls; real-device visual validation remains open and no historical data is fabricated.
- [x] Add completed-match exact-prediction streaks and virtual achievement badges.
- [x] Add public completed-match result card, PNG download and copy/share controls.
- [x] Add public team/player profiles and completed-match recorded career/recent statistics.
- [x] Add private fan favorites for teams and players, separate from notification consent.
- [ ] XP/levels/challenges and selective AI summaries; expand profiles to full paginated match history.
- [ ] Defer complex tournaments, private leagues, fantasy, 3D and high-volume multilingual AI until core criteria are met.

## Open constraints
- The full original contest statement could not be independently found in the repository; the recorded contract summary is in `BACKEND_DECISIONS.md` and must be checked against the original source.
- Never reset or delete production data. Never assume local tests prove hosted availability, AI capacity, real device push or latency guarantees.

### Contextual simulation follow-up
- Experimental fictional fixture deliveries now use saved skills/styles, pitch and pressure; model remains synthetic and uncalibrated. Assess distribution and tune only against an agreed gameplay objective; do not represent it as factual or predictive.
- Profile added fixture/lineup reads and verify hosted cadence and recovery under real worker restarts/outages. Upgrade and test production only after backup; old immutable snapshots intentionally retain null styles.
- Full test coverage requires distinct disposable `TEST_DATABASE_URL`, `TEST_SIMULATION_DATABASE_URL` and `TEST_CONTINUITY_DATABASE_URL` databases, plus `TEST_REDIS_URL`; the latter two are dedicated destructive/high-volume test databases. Absent URLs skip dependent tests.

## Favorites rollout
Favorites migration and tests passed on disposable local databases; the full isolated server suite passed 89/89. Deploy migration `20270104000000_fan_favorites` only after backup and staging rehearsal. Favorites do not subscribe fans to alerts; result and prediction-opportunity alerts are implemented but still need real-device verification.

## Cross-app ticker
- [x] Show a non-animated demo match ticker using the existing sequence-checked stream, with reconnecting, innings-transition and offline snapshot labels.
- [x] Add fixed-choice, current-cycle fan reactions with one replaceable choice per fan and rate limits.
- [x] Let fans remove their current reaction or clear their stored reactions across matches.
- [x] Add a fixed live-match fan poll with team/tie choices, private vote removal and cycle isolation.
- [ ] Define automatic poll/reaction retention, backup handling and production abuse controls. Implement configurable polls, language selection and any multi-match ticker separately.

## Next: language, AI and alerts
- [x] Add independently opted-in completed-match result push; actual provider and physical-device delivery remain untested.
- [x] Implement independent prediction-opportunity consent, cooldown and pre-send stale-cycle checks; real-device delivery remains unverified.
- [ ] Implement English and Hindi selection and translate the agreed interface, with accessible persistence and fallbacks.
- [x] Add short completed-match factual summaries and disabled-by-default, bounded AI-assisted presentation.
- [ ] Verify the existing AI provider, actual model, quota, cost and staging behavior before enabling AI assistance; no provider or quota has been verified here.

### Current implementation checkpoint (English/Hindi, prediction alerts, replay, visuals)
- **English/Hindi selection: partial.** A persistent chooser translates navigation and labels the English fallback; full Hindi coverage, an explicit first-use choice, dynamic content and notification language remain open.
- **Prediction-opportunity push:** separately consented, default off. Events are queued transactionally on opening an over; worker checks current window, consent at event time, vote state and age, with 60-second per-device cooldown. Failures consume the cooldown. Browser delivery/provider acceptance and physical-device behavior are not validated.
- **Historical probability graph:** reconstructs current experimental-model estimates at eligible recorded over boundaries for complete supported matches. These are not historical displayed estimates or real-world odds; ties appear in the table. It fails closed for inconsistent records and has bounded worker concurrency, timeout and rate limiting.
- **Synthetic field visuals:** optional `VISUAL_SIMULATION_ENABLED=true` queues visual work in the scoring transaction for a separate worker to persist synthetic directions and fielder positions. Default off pending staging and visual review; no legacy backfill. This is invented simulation, not real player tracking. Live and archive analytics show the latest recorded visualization when available. CSS reduces motion for reduced-motion users.
- Fresh and populated disposable migration checks passed; server suite 104/104 and production frontend build passed. Mocked analytics/alerts browser tests, responsive widths and PWA offline checks passed. Actual push, deployment, and end-to-end real-device visual performance remain unverified. Production databases were not migrated.

### Follow-up implementation checkpoint
- Avatar uploads now default to **database**; photos are public and unmoderated by user request. Existing avatars remain readable and owners can delete even with `AVATAR_STORAGE=disabled`. Deletion does not erase retained backups. No automatic retention deletion is enabled: retain records pending an approved policy and monitor database growth. This is a temporary non-destructive default, not a completed legal/retention policy.
- Visual creation runs in a separate `visuals` worker. The simulator commits a small visual request with the ball, but no longer reads lineups or generates/inserts the visual inside scoring. Failures retry with backoff and after five failures are marked `VISUAL_FAILED`; they can leave a visual absent and must be monitored. Scoring still depends on its authoritative database/outbox transaction. Configure `VISUAL_SIMULATION_ENABLED=true` **and** run the Compose `visuals` profile for new visual requests; default is off. No legacy backfill.
- An English/Hindi language chooser now persists a browser preference and translates navigation only. A visible Hindi notice states that the rest remains English. This is **partial**, not full localization: screen content, validation, data/AI text, notification copy, initial explicit choice and comprehensive accessibility testing remain open. Dynamic content has an honest English fallback; it has not been translated.
- CI now provisions isolated backend databases, fails on skipped tests, and defines Chromium browser/PWA runs; the GitHub-hosted workflow itself has not been run here. Local two-hub/reconnect and injected visual-worker failure tests passed. External provider, hosting, real-device, staging security, fault-injection and real 50-client validation remain open.
- Prediction-opportunity sends now request push-provider TTL zero to reduce late queued alerts; network races and provider/device behavior can still yield stale display. Mocked push regression passed; no actual device or provider was used.
- Latest isolated backend regression after worker/CI/language changes: **106/106 passed, zero skipped**. After the later TTL-zero change, targeted prediction/result/wicket push regression passed **6/6**. This is local evidence; hosted CI has not been run.
- All local `scripts/test-*.py` checks passed across the run after correcting two previously ambiguous test locators; these include mocked Chromium UI, responsive, navigation, transition and PWA checks. They were run against the existing local services, not GitHub CI or physical devices.
