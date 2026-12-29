# Krikbuzz Live — local setup guide

This guide runs the React/Vite frontend, Node.js API, PostgreSQL, Redis and simulated match on your own computer. The included match is a continuous simulation, not a real cricket feed.

## 1. What you need

- **Node.js 20.19 or newer within Node 20**, or a compatible newer LTS version, and npm. The project was tested locally with Node 20.20.2. Check with `node --version` and `npm --version`.
- **Docker Desktop** with Docker Compose running. Docker runs PostgreSQL and Redis; Node runs the application. Alternatively, see the manual database option below.
- A terminal, a modern browser, internet access for `npm ci`, and free local ports **5432**, **6379**, **3000** and **5173**.
- Windows users can use PowerShell. macOS/Linux users can use Terminal. All commands below are run from the extracted project root: the folder containing `package.json` and `compose.yml`.

The development database password in `compose.yml` is for local use only. This guide and Compose setup are not production security instructions.

## 2. Extract and configure

1. Clone the public repository (or extract an archive). Open a terminal in its root folder.
2. Create a private environment file:

   **macOS/Linux:**
   ```sh
   cp .env.example .env
   ```
   **Windows PowerShell:**
   ```powershell
   Copy-Item .env.example .env
   ```
3. Generate a random local JWT secret:
   ```sh
   node -p "require('node:crypto').randomBytes(48).toString('base64url')"
   ```
4. Open `.env` in a text editor and replace the `JWT_SECRET` placeholder with the generated value. Keep it private; never commit or share `.env`. The default database and Redis URLs match the included local Docker Compose file. Leave AI provider keys and VAPID settings empty unless you are ready to configure those features.

**Important:** The API refuses to start with the example JWT placeholder. You must replace it with your own random value.

## 3. Start PostgreSQL and Redis

Start Docker Desktop, then run:

```sh
docker compose up -d postgres redis
docker compose ps
```

Wait until both containers are healthy. The containers bind their database ports to your computer's loopback interface, not the public network. Their named volumes keep the database and Redis data between normal restarts. If a port is already occupied, stop the conflicting service or deliberately change both the Compose port mapping and the corresponding `.env` URL.

## 4. Install dependencies, migrate and seed

Run in the project root:

```sh
npm ci
npm run db:generate
npm run db:deploy
```

Then seed the demo match. Use the command for your shell:

**macOS/Linux or Git Bash:**
```sh
docker compose exec -T postgres psql -U krikbuzz -d krikbuzz -v ON_ERROR_STOP=1 < server/sql/demo_seed.sql
```

**Windows PowerShell:**
```powershell
Get-Content -Raw server/sql/demo_seed.sql | docker compose exec -T postgres psql -U krikbuzz -d krikbuzz -v ON_ERROR_STOP=1
```

The seed creates the `demo` match and its teams. The simulator starts the innings and produces balls after it is launched. Seeding is designed to be repeatable for the supplied fixture IDs; do not use it blindly on a database with conflicting existing records.

## 5. Start the app

Open **four separate terminals**, each in the project root, and leave all four running:

| Terminal | Command | Purpose |
|---|---|---|
| 1 | `npm run dev:server` | API and WebSocket hub |
| 2 | `npm run dev:simulator` | Continuous simulated match |
| 3 | `npm run dev:outbox` | Dispatches live ball, chat and commentary events |
| 4 | `npm run dev:client` | React/Vite frontend |

Open **http://localhost:5173**. On the home screen, wait for the live connection and select **View match**. The simulator targets one delivery every 2.5 seconds; overs have six legal deliveries, so wides and no-balls do not advance the legal-ball count.

Create a fan account using the sign-in dialog. Fan accounts can make predictions and view their prediction history. Chat sending and Ask need a configured AI provider as explained below. Admins are separate accounts and cannot submit fan predictions or send fan chat.

Each command must stay running. Use Ctrl+C in each terminal to stop it. Stop the database containers with `docker compose stop`. **Do not use `docker compose down -v` unless you intentionally want to delete the local database volumes.**

## 6. Optional AI features

Without a valid private AI key, the scoreboard and simulator still work. Chat sending and Ask fail closed, and commentary shows a clearly labelled factual fallback rather than an AI-generated line. Commentary jobs can accumulate until a worker is configured.

The deployed app uses AI Credits with Mistral Nemo; Gemini is supported as an alternative. In your private local .env, select one provider after verifying its access, privacy settings, quota, cost and compatible model:

- AI Credits: set `AI_PROVIDER=aicredits`, `AICREDITS_API_KEY`, `AICREDITS_MODEL=mistralai/mistral-nemo`, `AICREDITS_BASE_URL=https://api.aicredits.in/v1`.
- Gemini: set `AI_PROVIDER=gemini`, `GEMINI_API_KEY` and a compatible `GEMINI_MODEL`.
- Set provider RPM/RPD limits and interactive reserves against your actual key quota and cost budget. Never include provider credentials in frontend code or source control.

Restart the API and start `npm run dev:ai` in another terminal. Commentary is asynchronous and may initially show factual fallback. Ask selects a bounded intent and renders stored facts; the moderation adapter blocks unapproved content. The cloud default batches five deliveries; local defaults may differ. See [AI usage](AI_USAGE.md) for recorded provider evidence and limitations. Actual complete AI coverage is still pending.

For cloud deployments, use [infra/cloud.env.example](infra/cloud.env.example) and [the multi-platform runbook](docs/MULTIPLATFORM_DEPLOYMENT.md), not the local Docker credentials.

## 7. Optional wicket push notifications

Push notifications are opt-in and require a supported browser, a secure origin and VAPID keys. `localhost` is normally treated as a secure origin for development; real deployment requires HTTPS. On supported iOS/iPadOS versions, the app must first be added to the Home Screen. The local development Vite server does not register the production service worker, so use the built-app procedure in `docs/PWA_PUSH.md` or a properly configured HTTPS deployment.

1. Generate your own VAPID pair in a secure terminal:
   ```sh
   npx web-push generate-vapid-keys
   ```
   The command prints a private key. Keep it secret and do not share its output.
2. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and a real contact `VAPID_SUBJECT`, such as `mailto:you@example.com`, in your private `.env`.
3. Restart the API and start an additional terminal:
   ```sh
   npm run dev:push
   ```
4. In a supported installed/built app, sign in as a fan, open **Alerts** and choose **Enable alerts on this device**. You can remove the device or pause alerts in that screen.

Only wicket alerts are implemented. Notification delivery can be delayed or missed, and duplicates are possible. Real push delivery and real-device installation have not yet been verified. See `docs/PWA_PUSH.md` for limitations, privacy and operations.

## 8. Create a local admin account (optional)

Public registration creates fans only. To create an admin, temporarily add these entries to your private `.env` with your own values:

```dotenv
ADMIN_EMAIL=your-admin@example.com
ADMIN_NAME=Local Admin
ADMIN_PASSWORD=choose-a-private-password-at-least-8-characters
```

Then run:

```sh
npm run admin:create
```

Remove the three `ADMIN_` lines from `.env` afterwards. This command creates a new account; it deliberately refuses to promote or overwrite an existing account. Sign in with the new account to access the **Admin** screen. Do not use a real production password in a shared development environment.

## 9. Build and test

Build the frontend:

```sh
npm run build
```

Run the default automated tests:

```sh
npm test
```

Tests requiring PostgreSQL or Redis are **skipped** unless both test-service variables are configured. To run the full database integration suite, first create a separate **disposable** test database. The tests leave fixture rows behind; never point them at your normal development database or production.

Create and seed it once:

**macOS/Linux or Git Bash:**
```sh
docker compose exec -T postgres psql -U krikbuzz -d postgres -c 'CREATE DATABASE krikbuzz_test;'
DATABASE_URL='postgresql://krikbuzz:krikbuzz_local@localhost:5432/krikbuzz_test?schema=public' npm run db:deploy
docker compose exec -T postgres psql -U krikbuzz -d krikbuzz_test -v ON_ERROR_STOP=1 < server/sql/demo_seed.sql
```

**Windows PowerShell:**
```powershell
docker compose exec -T postgres psql -U krikbuzz -d postgres -c 'CREATE DATABASE krikbuzz_test;'
$env:DATABASE_URL='postgresql://krikbuzz:krikbuzz_local@localhost:5432/krikbuzz_test?schema=public'
npm run db:deploy
Remove-Item Env:DATABASE_URL
Get-Content -Raw server/sql/demo_seed.sql | docker compose exec -T postgres psql -U krikbuzz -d krikbuzz_test -v ON_ERROR_STOP=1
```

If `krikbuzz_test` already exists, skip the `CREATE DATABASE` command and make sure it is disposable and migrated/seeded.

Run the full suite:

**macOS/Linux or Git Bash:**
```sh
TEST_DATABASE_URL='postgresql://krikbuzz:krikbuzz_local@localhost:5432/krikbuzz_test?schema=public' TEST_REDIS_URL='redis://localhost:6379' npm test
```

**Windows PowerShell:**
```powershell
$env:TEST_DATABASE_URL='postgresql://krikbuzz:krikbuzz_local@localhost:5432/krikbuzz_test?schema=public'
$env:TEST_REDIS_URL='redis://localhost:6379'
npm test
Remove-Item Env:TEST_DATABASE_URL, Env:TEST_REDIS_URL
```

Verify the summary for passed, failed **and skipped** tests. Tests use mock AI and push providers; passing them does not prove real-provider or hosted behaviour.

## 10. Without Docker

Install PostgreSQL and Redis locally instead. Create a development PostgreSQL user and an empty database, set `DATABASE_URL` and `REDIS_URL` in `.env` to your services, and run the install/migration commands from section 4. The PostgreSQL URL in `.env` includes Prisma's `?schema=public`; standard `psql` commands should use a normal libpq connection without that parameter. Seed with your local PostgreSQL client, for example:

```sh
psql -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME -v ON_ERROR_STOP=1 -f server/sql/demo_seed.sql
```

Use your actual database user and name; authenticate securely when prompted. Then start the four application terminals from section 5. For integration tests, create a different disposable database and configure its URLs as in section 9.

## 11. Troubleshooting

- **API says JWT secret is invalid:** replace the example value in `.env` with a new random value of at least 32 characters; restart the API.
- **Cannot connect to PostgreSQL or Redis:** confirm Docker Desktop is running, `docker compose ps` shows healthy services, and `.env` points at the correct local ports.
- **No balls or live updates:** confirm both `npm run dev:simulator` and `npm run dev:outbox` are running, in addition to the API and frontend. A second simulator for the same match will refuse the leadership lock.
- **Browser shows a WebSocket/origin error:** open the exact origin configured by `APP_ORIGIN` and `WS_ALLOWED_ORIGINS` (normally `http://localhost:5173`) and check that port 5173 is free.
- **Chat or Ask returns unavailable:** those features require a valid Gemini configuration; they intentionally do not bypass moderation or fabricate AI responses when the provider is unavailable.
- **PWA install/offline not available in Vite dev mode:** the service worker is registered for the production build, not `npm run dev:client`. See `docs/PWA_PUSH.md`.
- **Push says not configured:** configure VAPID keys and run the push worker. A server that exposes a public key does not by itself prove the worker or a device can receive notifications.
- **Unexpected install/migration errors:** check your Node version, use `npm ci` from the project root, verify the database is available and consult `README.md` and `docs/DEPENDENCY_ASSESSMENT.md`. Prisma has scoped dependency overrides that were locally tested but are not an upstream-supported combination.

## Included documentation

- `README.md` — project status, implemented features and known limitations.
- `docs/AI_COMPLIANCE_REVIEW.md` — commentary design and unverified AI requirements.
- `docs/PWA_PUSH.md` — PWA and push setup and limitations.
- `docs/DEPENDENCY_ASSESSMENT.md` — Prisma dependency override assessment.
- `docs/DEPLOYMENT.md` and `docs/OPERATIONS.md` — deployment, monitoring, backup and recovery preparation.

The project is a development build. Public deployment, real AI/provider verification, real-device push testing and the official hosted 50-client test remain outstanding.
