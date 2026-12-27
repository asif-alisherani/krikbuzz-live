# Krikbuzz Live — Full Development Plan

**Status:** Planning baseline · **Target submission:** Sunday 27 December, 11:59 PM IST, as stated in the supplied competition brief.  
**Availability target:** 31 January 2027 is stated in the supplied architecture, not independently in the competition excerpt.  
**Current assets:** Standalone, responsive HTML/CSS/JS prototype; PostgreSQL/Prisma database package with a follow-up ownership migration; product/architecture documents. No integrated production backend or hosted match has been verified.

## 1. Goal and non-negotiable acceptance

Deliver a publicly reachable mobile-first live match centre, with a persistent always-live simulated match, real accounts and fan interactions. Every mandatory item must work on the hosted link, not just locally.

| Area | Acceptance target |
|---|---|
| Authentication | Fan signup/login, admin and fan roles enforced server-side, bearer token auth. Admins cannot perform fan-only participation. |
| Live scoring | Every delivery persisted in match-scoped sequence; correct score, wickets, legal overs and run rate. Match ID remains `demo` across cycles. |
| Simulator | At least one ball every 3 seconds per brief; target 2.5 seconds. Five overs/innings is a configurable design choice. Loop match cycles without resetting sequence. |
| Realtime | Every active client receives every ball within 1 second in the official 50-client test. Replay every missed ball in order before live handoff. Measure on the hosted link. |
| Predictions | One fan prediction per eligible over, locked when the first delivery commits; exact bucket 10, adjacent 3, other 0; live leaderboard. |
| Chat | Match-scoped realtime, authenticated fan sending, 5 messages / 10 seconds, AI moderation; abusive content returns 422 and is not broadcast. |
| AI | One AI-generated line per ball from ball data only, asynchronously without blocking live feed. Ask answers from stored data and refuses unsupported questions. Fallback does **not** independently satisfy AI commentary coverage. |
| Product | Responsive, mobile-first UI; loading, empty, error, keyboard and screen-reader basics. |
| Delivery | Mandatory contract and tests, deployment, documentation and meaningful commits; working hosted link before deadline. |

## 2. Confirmed choices

- Frontend: React + Vite + React Router, CSS or Tailwind, Lucide icons. Preserve the approved mobile glassmorphism, animated waves, black brand bars, mobile bottom navigation and frosted authentication overlay. Motion must respect system/user preference.
- Backend: Node.js + Express, JavaScript ES modules, Zod, Prisma and native `ws` WebSockets.
- PostgreSQL is authoritative. Redis supports pub/sub, rate limiting and BullMQ coordination; Redis is not the match record.
- Background processes: simulator, outbox dispatcher and AI worker are separate startable processes within one modular repository. A single public origin routes static UI, `/api/*` and `/ws`.
- Public Ask with rate limiting. Guests and admins may read public features; only fans predict and send chat; only admins access admin controls.
- Five overs per innings by default; two innings per cycle; partial last over is void for prediction scoring. Confirm edge cases that the official brief does not define before locking them into tests and UI copy.
- AI provider: Gemini is the current proposal, not yet confirmed. Actual quotas, billing, latency and availability must be checked before committing to it. A different permitted provider is acceptable if needed.

## 3. Repository and deployment structure

```text
krikbuzz-live/
  client/       React + Vite, routes, UI components, state, API + WS clients
  server/       Express API, scoring, realtime hub, simulator, outbox, workers
    prisma/     schema and ordered SQL migrations
    tests/      unit, integration, contract, concurrency, websocket
  infra/        reverse proxy, container definitions, deployment config
  scripts/      replay and 50-client load harnesses
  docs/         architecture, API, operational runbook, test evidence
  compose.yml
  README.md
```

Move or copy the reviewed `krikbuzz/database/` package into `server/` while preserving both migration files and their order. The second migration adds `overs.match_id`; every new over insert must supply it. Never rewrite an already-applied migration or use `prisma db push` as a replacement for SQL-only constraints. Detect existing cross-match prediction pointers before deployment; the migration intentionally fails if they exist.

## 4. Frontend implementation

### 4.1 Convert the prototype to a real React app

- Extract design tokens, responsive layout, animated background, logo and glass card styles from the existing prototype. Do not embed fake API functionality as if it were live.
- Build shared components: app shell, desktop sidebar, five-item mobile bottom pill, page headers, match cards, score summary, tabs, player tables, delivery chips, avatars, accessible dialog, form fields and state banners.
- Add routes: Home, match centre, Predict, Rankings, Chat, Profile; secondary views for scorecard, commentary, Ask, history, settings, notifications and admin. Preserve match/cycle context across routes.
- Auth opens as a floating frosted dialog with a blurred backdrop on desktop and full-screen overlay on mobile. Use focus trap, Escape/backdrop close where appropriate, return focus and return the fan to the action they started. Avoid closing the dialog accidentally while a request is submitting.
- Separate demo placeholders from real server data. Label a simulated match clearly, but do not label working live events as static sample data. Never show fabricated statistics as if calculated by the backend.

### 4.2 Screen features

| Screen | Data and behavior |
|---|---|
| Home | Match listing, live/completed/all filters, selected match, connection status, empty/loading/error and retry. |
| Match centre | Snapshot scoreboard, legal overs, run rates, target, remaining balls, participants, recent deliveries, latest commentary and shortcuts. |
| Scorecard | Innings selector; batting and bowling figures, extras, fall of wickets, yet-to-bat; horizontal scrolling on narrow screens. |
| Commentary | Latest first, filters, pagination, pending/AI/fallback source, merge asynchronous commentary by ball sequence. |
| Predictions | Match and unique innings ordinal/over, server-driven eligibility, select/submit, duplicate/locked/void/pending/scored states; prompt guests and exclude admins. |
| Rankings/history | Cycle-aware ranking, current fan position and scored/pending/void history; no inferred ranking for guests. |
| Chat | Read-only for guests/admins; authenticated fan composer; sending, moderation/422, rate limit/429 and connectivity feedback. Render user text as text, not HTML. |
| Ask | Public prompt, suggestions, answer/refusal/loading/retry; preserve match context. No unsupported facts or fake AI labels. |
| Profile/settings | Fan stats and logout, accessible motion control; admin-specific navigation without fan actions. Notifications and push are optional after P0. |
| Admin | Separate protected UI for simulator status and idempotent ensure-running action; additional analytics only after mandatory work. Server remains authoritative. |

### 4.3 Client state and resilience

- Fetch one consistent match snapshot with sequence watermark S; connect to WebSocket with `since=S`.
- Use a match reducer that applies only the next contiguous ball; ignore duplicates; if a gap appears, reconcile/reconnect. Merge commentary independently by sequence.
- Use bounded UI lists and history pagination; expose connecting, live, reconnecting, offline and last-updated states. Pause prediction submission if connection state makes eligibility uncertain; server remains authoritative.
- Store credentials according to an explicit security decision. For MVP, in-memory JWT limits persistence but requires signing in after refresh; if choosing storage, document XSS trade-offs. Never put tokens in URLs or caches.
- Make actual accessibility checks with keyboard and screen readers; ensure focus visibility, semantic labels, modal focus return and touch targets. Test reduced motion.

## 5. Backend implementation

### 5.1 Foundation, contracts and auth

- Express app factory separate from process entrypoint; consistent JSON error format, input validation, CORS/origin configuration, request size limits, security headers and structured logs without secrets.
- `/api/health` returns exactly `{ "status": "ok" }`; add separate readiness check for PostgreSQL and Redis.
- Implement signup/login with normalized email, bcrypt password hash, a role-forced fan signup, JWT bearer verification and DB-backed role checks for protected actions. Admin creation is a controlled CLI/environment-based process, never public signup. Protect login and signup from abuse.
- Add mandatory endpoints exactly as in `BACKEND_DECISIONS.md`; add snapshot, scorecard, chat history, profile/history, admin and readiness endpoints as needed without breaking mandatory shapes. Preserve `{"balls":[...]}` and `{"answer":"..."}` and ensure all deliveries after `since` are returned, not silently truncated.

### 5.2 Scoring and simulator

- Implement the ball reducer as pure functions with fixtures for dot, 1–3, 4, 6, wide, no-ball, wicket, legal-ball count, over closure, all-out, chase, tie and cycle transition. Document the simplified dismissal/no-ball rules and any omitted real-world cases.
- At each target tick, use one simulator leader per match with a dedicated-session advisory lock, plus a match row lock and `next_ball_at` guard; do not put session locks on pooled connections.
- Within one transaction: lock match then over; lock the prediction window on the first delivery including illegal deliveries; calculate ball; allocate next seq; persist ball and projections; settle or void over; close innings/cycle; write distinct outbox intents; update next tick. Commit before broadcasting.
- Each restart resumes from PostgreSQL and never fabricates missing historical deliveries or resets seq. Precreate the next eligible over and ensure a fair prediction window at innings transitions without violating cadence.
- Five overs is stored in the DB; cycle identity and innings ordinal persist across loops. Validate team/participant ownership and over eligibility in service transactions. The database ownership FK does not enforce prediction timing.

### 5.3 Realtime and delivery

- Native `ws` endpoint accepts match ID and last contiguous seq. Snapshot/replay-to-live handoff must buffer concurrent events, capture high-water, send sorted replay, drain buffered events and repair gaps. Use a per-socket serialized queue; deduplicate before sending.
- DB `balls` is the durable replay log; Redis pub/sub notifies hub instances. Outbox dispatcher sends after commit and retries with leases/claim tokens; consumers are idempotent.
- Fan-out is match-scoped. Handle heartbeats, disconnect, reconnect, backpressure and replay cursors. Commentary/chat/leaderboard events are separate from the ball cursor.
- Test one hub first, then two hubs with Redis for G1. Instrument commit-to-client latency, missing/duplicate sequences and reconnect completion.

### 5.4 Predictions, leaderboard and chat

- Prediction transaction uses lock order match → target over, checks actual fan role, advertised target, OPEN state and unique user/over. Server returns conflict for duplicate/locked picks; client does not use a timer as authority.
- Settle exactly once after six legal deliveries, including extras in over runs. Score exact/adjacent/other = 10/3/0 and void incomplete final overs under our chosen rule. Broadcast/refetch leaderboard after settlement.
- Derive cycle leaderboard from scored predictions with deterministic tie order and calculate fan accuracy from settled predictions.
- Chat: authenticated fan, match-scoped Redis rate limit (5 attempts per 10 seconds), input validation, AI moderation, 422 for abusive content, 429 on limit and fail-closed 503 on moderation outage. Save and publish only approved content; escape display output.

### 5.5 AI and worker

- On every committed ball, publish its score immediately and queue a stable ball-ID commentary job separately. Supply only whitelisted ball facts to the model; validate output and use a deterministic factual rendering/fallback for outages while accurately reporting source.
- Track AI-generated coverage per committed ball, queue age, retries, cost/quota and failures. A fallback or a later AI line does not erase the need to meet the official per-ball AI requirement. If provider capacity cannot support it, change provider or provision capacity before submission; verify empirically.
- Ask: intent classification → allowlisted DB query from a consistent snapshot → deterministic answer based on facts → explicit refusal for unsupported questions. Never execute model-generated SQL or trust generated numeric claims. Public rate limit.
- G2: calculate trusted innings facts, generate and validate three grounded highlights asynchronously after core coverage works.

### 5.6 Admin, security and operations

- Admin-only simulator ensure-running operation must be idempotent and must not interrupt a healthy demo; expose heartbeat, last-ball age and worker/queue state.
- TLS, private DB/Redis, restricted origin/CORS, secure secrets, low-privilege DB users, login throttles, defensive headers and safe WebSocket origin checking.
- Do not log passwords, tokens or raw rejected chat. Plan backup, restore, migration, data retention, disk and queue monitoring. Never commit credentials.

## 6. Integration and contract boundary

1. Define versioned response models and test fixtures before frontend wiring. The official brief explicitly requires health, auth, ball history, WS type/seq, predictions, Ask, chat and simulate paths. Do not invent extra required response fields for official tests; add fields compatibly where useful.
2. Wire frontend auth and match reads first, then live score, then predictions/rankings/chat and AI. Remove mock mode from production paths, or mark it explicitly if intentionally retained for development.
3. Keep snapshot and cursor consistent; reconnect with last **applied contiguous** seq. AI updates use ball ID/seq and must not mutate already committed cricket facts.
4. Document every failure state, especially lost connection, expired auth, stale prediction window, moderation rejection/outage and AI pending/fallback.

## 7. Quality assurance

| Layer | Required tests |
|---|---|
| Unit | Reducer scoring, extras, legal overs, all-out/chase, cycle rollover, bucket mapping, points matrix, authorization helpers. |
| DB integration | Migrations on fresh and populated test PostgreSQL; seed idempotency; cross-match pointer rejection; append-only ball log; outbox retries; backup/restore. |
| API contract | Required paths, exact health/auth/history/Ask shapes, bearer auth and roles, correct status/error handling, duplicate and locked predictions, abuse 422. |
| Concurrency | Prediction vs first delivery using shared lock order; duplicate prediction; one simulator owner; settlement and outbox idempotency. |
| WS/replay | Multiple clients, ordered unique seq, disconnect and replay while deliveries continue, replay/live handoff, dropped/duplicate Redis notifications, slow client and restart. |
| AI/moderation | Mock delays/errors without score blocking; validate no invented facts; unsupported Ask refusal; moderation false/error handling; measure actual AI coverage and provider quota. |
| UI | All primary flows at 320/375/768/1024/1440 widths; keyboard-only, screen-reader basics, reduced motion, forms, loading/empty/error and offline/reconnect states. |
| Hosted load | 50 independent clients for a sustained window, synchronized timing, report all deliveries, latency p50/p95/p99/max, missing/duplicate counts and ordered reconnect replay. Every ball to every active client within 1 second is the requirement; do not report success without evidence. |

Automated tests should run in CI. Record environment, sample duration and results separately from claims in README. The official evaluator's environment may differ from internal tests.

## 8. Delivery milestones and schedule (IST)

Dates below are a proposed schedule, not evidence of completed work. The competition deadline is **27 Dec, 11:59 PM IST**; prioritize working P0 on a public URL over polishing bonus features.

| Date | Milestone / exit gate |
|---|---|
| 21 Dec | Establish repository, provisioning and migration plan; run real PostgreSQL migration; baseline React shell and Express health; choose AI provider after quota check. |
| 22 Dec | Auth/roles and match reads; deterministic scoring reducer and simulator with tests; persistent sequence and seeded `demo`. |
| 23 Dec | Native WebSocket, replay handoff, outbox and basic live UI; deploy a first public version; start 50-client tests early. |
| 24 Dec | Predictions, concurrency/settlement, leaderboard, fan chat/rate limiting and moderation; connect UI states. |
| 25 Dec | Async AI commentary, verified Ask, quota/coverage checks; finish mobile UX, auth overlay, loading/offline/accessibility states. |
| 26 Dec | Hosted reliability/load tests, recovery/fixes, full contract suite, README and architecture; G1/G2 only when P0 is stable. |
| 27 Dec | Final incognito end-to-end run, deployment health and test evidence; submit live URL and public repo before 11:59 PM. |

Schedule can be rearranged based on actual start time and risk. If behind: keep mandatory contract, stable scoring/replay, mandatory AI/chat, real UI and public deployment; defer push, PWA, voice and advanced analytics. Do not silently drop mandatory requirements.

## 9. Release checklist

- [ ] Correct public URL, TLS, `/api/health`, `/ws` upgrade and private DB/Redis.
- [ ] Fresh signup/login and proper fan/admin permissions; no committed secrets.
- [ ] `demo` live, 2.5-second target observed, sequence persists across cycles/restarts.
- [ ] Correct scoreboard and scorecard; delivery sequence and prediction locking verified.
- [ ] Full replay across disconnect while new balls arrive; measured 50-client performance.
- [ ] Live chat, moderation 422, rate limit; grounded Ask and AI commentary coverage measured.
- [ ] UI works on small mobile and desktop with keyboard/reduced motion; honest connectivity and error states.
- [ ] Prisma migrations applied in order, backups and operational recovery tested.
- [ ] README setup, environment template, contract, feature matrix, tests and AI usage; architecture and walkthrough notes; public repo and meaningful commits.
- [ ] Mandatory hosted flows tested in incognito. Submit before deadline; maintain availability through the separately specified target if required.

## 10. Risks and early decisions

1. **AI coverage and quota:** 2.5 seconds is up to 34,560 ball commentary requests/day before chat moderation, Ask or retries if implemented one-request-per-ball. At 3 seconds it is 28,800/day. Check the actual provider/model limits and cost now; batching must preserve one validated AI line per ball and bounded latency.
2. **Prediction transition window vs cadence:** specify/test exactly when first over becomes eligible and the simulator advances; no UI-inferred locks.
3. **Outbox and replay correctness:** publish only committed facts, handle duplicate/lost notifications and serialize handoff. A successful basic socket demo does not prove no gaps.
4. **Provider/hosting reliability:** verify quotas and availability; keep a fallback hosting plan and a recovery runbook. A deterministic commentary fallback maintains UX but does not prove official AI coverage.
5. **Time budget:** deploy an early end-to-end vertical slice and test mandatory features continuously. Avoid optional bonus work until mandatory hosted tests pass.
6. **Privacy/retention:** define account/chat deletion policy and secure push subscription storage before claiming production readiness.

## 11. Next concrete sprint

1. Create repository layout; move reviewed DB package without modifying migration history; add environment templates and Compose for local PostgreSQL/Redis.
2. Scaffold the React shell from the approved prototype and an Express app with `/api/health` and `/api/ready`.
3. Run migration/seed against real local PostgreSQL and run regression tests including ownership, then implement fan/admin auth and `/api/matches`.
4. Build pure scoring reducer and tests before connecting simulator, then integrate a first live scoreboard over WebSockets.
5. Provision the public host and test the first vertical slice early, while separately verifying AI provider quota and costs.
