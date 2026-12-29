# Krikbuzz Live

A mobile-first, continuously simulated cricket match centre built with React, Node.js, PostgreSQL and Redis. All teams, players, deliveries and scores are fictional; this is not a real cricket data feed or a betting product. Predictions earn virtual points only.

## Live demo

- **Frontend:** [Krikbuzz Live](https://krikbuzz-live-theta-gray.vercel.app/)
- **API:** [Health check](https://api.krikbuzz.builtbyasif.qd.je/api/health) · [Readiness](https://api.krikbuzz.builtbyasif.qd.je/api/ready)
- **WebSocket:** `wss://api.krikbuzz.builtbyasif.qd.je/ws?matchId=demo&since=0`

The browser uses same-origin Vercel REST rewrites and connects directly to the API WebSocket host. For an evaluator that tests the API and WS contract, use `https://api.krikbuzz.builtbyasif.qd.je` as the base URL, not the static Vercel domain. The deployment branch remains `deploy/multiplatform-cloud`.

## Try it

1. Open the live frontend in a fresh browser window; choose English or Hindi.
2. Open Match to follow the simulated score, scorecard and commentary.
3. Sign up from the sign-in dialog with a unique disposable email (e.g. `fan-<unique>@example.com`) and a password of your choice. No email verification is required. This is the test fan login; use the same email/password to sign in again. Do not use a real password or personal profile data.
4. Before an over begins, choose a prediction bucket (0–5, 6–10, or 11+ runs). One prediction per over; 10 points for exact, 3 adjacent, 0 otherwise; partial overs may be void.
5. Try Chat with a harmless message, and Ask the Match with “Who is the top scorer?”. Unsupported questions should be refused. Commentary may initially show factual fallback until the background AI batch completes.
6. Explore the leaderboard, match history, team/player profiles, notifications and account.

Admin accounts cannot be created through public signup. A repository owner can provision a dedicated test admin using the documented private local command; production administrator credentials are not included in this repository. See [evaluator guide](docs/EVALUATOR_GUIDE.md).

## Feature status (29 December 2026)

| Feature | Current state |
| --- | --- |
| Auth, fan/admin roles, live score, persistent ball log and replay | Implemented; public live score/WS observed |
| Predictions, scoring and leaderboard; realtime chat | Implemented; fan flow observed, full hosted contract run pending |
| AI commentary and grounded Ask | Live provider active; individual successful answers and AI commentary observed; full coverage, refusal and abuse tests pending |
| Responsive UI, history, fictional teams, bilingual interface | Implemented; latest client build and 13 frontend tests passed; physical-device review pending |
| 50-client, <=1 second live fan-out and <=3 second cadence | Local evidence exists; hosted acceptance still pending |
| AI innings summaries and two-instance Redis hub | Implemented in code; cloud AI summary disabled / one API instance deployed |
| Offline scorecard PWA, voice Ask, wicket push | Code present; hosted device verification pending; push worker/VAPID setup not included in current cloud launcher |

[Full feature status and evidence](docs/FEATURE_STATUS.md). The live deployment is not certified against every official evaluator condition.

## Local development

Use Node.js 22 LTS (or compatible Node 20.19+), npm and Docker Compose. The local database and Redis bindings are for development only.

```sh
git clone https://github.com/asif-alisherani/krikbuzz-live.git
cd krikbuzz-live
cp .env.example .env
# Windows PowerShell: Copy-Item .env.example .env
node -p "require('node:crypto').randomBytes(48).toString('base64url')"
# Put the generated secret into local .env as JWT_SECRET; never commit it.
docker compose up -d postgres redis
npm ci
npm run db:generate
npm run db:deploy
docker compose exec -T postgres psql -U krikbuzz -d krikbuzz -v ON_ERROR_STOP=1 < server/sql/demo_seed.sql
npm run db:seed-fictional
```

For the PowerShell seed command and full setup, see [LOCAL_SETUP.md](LOCAL_SETUP.md). Run each in a separate terminal:

| Command | Purpose |
| --- | --- |
| `npm run dev:server` | API and WebSocket server |
| `npm run dev:simulator` | Continuous simulated deliveries |
| `npm run dev:outbox` | Durable event dispatch |
| `npm run dev:client` | Frontend at http://localhost:5173 |
| `npm run dev:ai` | Optional configured AI provider; incurs provider usage |
| `npm run dev:admin` | Separate local admin interface |

Without a private valid AI key, commentary is factual fallback; Ask and chat moderation fail closed. Use `.env.example` for local setup and [infra/cloud.env.example](infra/cloud.env.example) for cloud variables. Do not add backend secrets to Vercel.

## Build and tests

```sh
npm run build
npm run build:admin
node --test client/tests/*.test.mjs client/tests/*.test.cjs
npm test
```

Some integration tests require isolated migrated test databases and Redis. The [CI workflow](.github/workflows/ci.yml) specifies those databases and fails on unexpected skips. Never run tests against the production database. Latest observed hosted CI run: [258 passed, 4 supervisor-related failures, 0 skipped](https://github.com/asif-alisherani/krikbuzz-live/actions/runs/52461817475). The build steps in that run were skipped after the test failure; separately, the client build and 13 client tests passed during the UI update. See [feature status](docs/FEATURE_STATUS.md) for the remaining checks.

## Documentation

| File | Purpose |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Cloud topology, data model, delivery flow and trade-offs |
| [LOCAL_SETUP.md](LOCAL_SETUP.md) | Detailed local setup |
| [docs/EVALUATOR_GUIDE.md](docs/EVALUATOR_GUIDE.md) | Test logins, required endpoint contract, walkthrough and live checks |
| [docs/FEATURE_STATUS.md](docs/FEATURE_STATUS.md) | Implementation versus actual acceptance evidence |
| [AI_USAGE.md](AI_USAGE.md) | AI-assisted development and runtime AI usage, safeguards and cost observations |
| [docs/MULTIPLATFORM_DEPLOYMENT.md](docs/MULTIPLATFORM_DEPLOYMENT.md) | Vercel/Voroa/Railway/Aiven deployment and rollback |
| [SECURITY.md](SECURITY.md) | Credential handling and vulnerability reporting |
| [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) | Detailed implementation walkthrough and historical completion notes |

Earlier development and local-audit documents remain available as historical records; where they conflict with the current deployment details, this README and the current feature status take precedence. For the previous development-batch README, see [the pre-handoff revision](https://github.com/asif-alisherani/krikbuzz-live/blob/5cae8f567fa83e3215cf5eeb3b7b594b74f700fb/README.md).

## Stack

React/Vite · Express · Prisma 6 · PostgreSQL · Redis/Valkey · native WebSockets · AI Credits (Mistral Nemo) / optional Gemini adapter. Hosted via Vercel, Voroa, Railway and Aiven. No external cricket-feed dependency.
