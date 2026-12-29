# Evaluator guide — Krikbuzz Live

## Public access

- User interface: https://krikbuzz-live-theta-gray.vercel.app/
- API base: https://api.krikbuzz.builtbyasif.qd.je
- WebSocket: `wss://api.krikbuzz.builtbyasif.qd.je/ws?matchId=demo&since=0`

The frontend is static Vercel with same-origin REST rewrites and direct WSS to Voroa. The API origin supports both REST and WebSockets; do not assume Vercel proxies WS upgrades. If the evaluator requires a single supplied origin for browser and WebSocket automation, verify its accepted configuration. Do not change the locked submission URL.

## Test accounts

Guests may view the public simulated match, standings, commentary, chat history and grounded Ask (subject to provider/rate limits). For fan-only flows, register a disposable unique email such as `fan-<unique>@example.com` and a new password through the UI, then log in with those values. No email verification is required. This avoids shared test-account password resets or public credentials. Use a synthetic name and do not supply real personal details.

For role tests on an isolated local database, create a dedicated administrator using the setup guide and privately set `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`, then run `npm run admin:create`. Do not expose production admin credentials. If a hosted admin login is required, the owner should issue a temporary dedicated account via a private channel; the separate admin UI is not confirmed hosted.

## Recorded required contract

The following reflects the contract captured in [BACKEND_DECISIONS.md](BACKEND_DECISIONS.md); the full original statement is not reproduced here. All protected calls use `Authorization: Bearer <token>`.

| Method | Path | Access / expected outcome |
| --- | --- | --- |
| GET | `/api/health` | Public; 200, `{"status":"ok"}` |
| POST | `/api/auth/signup` | Public; email, name, password; 201 token + FAN user |
| POST | `/api/auth/login` | Public; email, password; 200 token + user |
| GET | `/api/matches` | Public; includes `demo` |
| GET | `/api/matches/:id/balls?since=<seq>` | Public; ordered balls array |
| POST | `/api/matches/:id/predictions` | FAN; innings, over, bucket `0-5`, `6-10`, `11+`; 409 closed/duplicate |
| GET | `/api/matches/:id/leaderboard` | Public leaderboard |
| POST | `/api/matches/:id/chat` | FAN; text; 201 approved, 422 abusive, 429 rate limited, 503 moderation unavailable |
| POST | `/api/matches/:id/ask` | Public; question; response `{"answer":"..."}`, 503 if unavailable |
| POST | `/api/matches/:id/simulate` | ADMIN; fan receives 403 |
| WS | `/ws?matchId=<id>&since=<seq>` | Public; replay, ready, then live `type:"ball"` with increasing integer seq |

Additional read endpoints include `/api/ready`, `/api/matches/demo`, `/api/matches/demo/scorecard` and `/api/matches/demo/commentary`. Preserve required paths and response shapes. The original exact AI tool names have not been independently verified; current Ask implementation uses bounded classifier intents and server-side DB queries, not unverified named external tools.

## Suggested walkthrough

1. Open in an incognito window and watch a match; check overs and score relative to actual delivery events. Confirm a new cycle continues the global sequence.
2. Open a second client; compare incoming sequences. Disconnect/reconnect via the last contiguous seq and check replay. The client connects to the API WSS host.
3. Register/sign in a test fan. Predict while a window is open; a duplicate or late submission should be 409. Observe settlement at over end and leaderboard.
4. Send a clean chat message in one window and observe it in another. Confirm moderation/limit with dedicated synthetic test messages, not real user content.
5. Try “Who is the top scorer?”, “What is the score?”, “What is the run rate?”, “How many wickets?” and an unrelated question. Check answers against this match, not invented facts.
6. Note initial factual commentary and later AI update. Verify the source label from the API after the configured batching delay. A fallback is not evidence of AI completion.
7. Switch language and test narrow mobile layout, keyboard navigation, offline cache labels. Voice and push depend on browser support and configuration.

## Reproducible checks

Read-only CMD or shell examples (no secrets):

```sh
curl --fail https://api.krikbuzz.builtbyasif.qd.je/api/health
curl --fail https://api.krikbuzz.builtbyasif.qd.je/api/ready
curl --fail https://api.krikbuzz.builtbyasif.qd.je/api/matches/demo
```

The contract script creates a throwaway account, submits a prediction if a window is open, and makes billable Ask calls; optional `--chat` and `--abuse` write/probe chat. Run only with owner permission and sufficient AI budget; staging preferred.

```sh
node scripts/contract-check.mjs https://api.krikbuzz.builtbyasif.qd.je --chat --abuse
```

Supply `CONTRACT_ADMIN_EMAIL` and `CONTRACT_ADMIN_PASSWORD` privately for the optional admin check. Review WARNs as well as FAILs; a closed prediction window or skipped admin check is not a pass. Never print passwords or bearer tokens.

For the hosted 50-client test, obtain permission first (resource-limited service). From a synchronized machine:

```sh
BASE_URL=https://api.krikbuzz.builtbyasif.qd.je CONFIRM_AUTHORIZED_LOAD=yes CLIENTS=50 DURATION_SECONDS=600 node scripts/ws-load-test.mjs
```

Windows CMD equivalent:

```bat
set "BASE_URL=https://api.krikbuzz.builtbyasif.qd.je"
set "CONFIRM_AUTHORIZED_LOAD=yes"
set "CLIENTS=50"
set "DURATION_SECONDS=600"
node scripts/ws-load-test.mjs
```

Capture p50/p95/p99/max, >1000 ms count, sequence gaps, duplicates, reconnect and cadence >3000 ms. The harness uses DB transaction timestamps rather than exact commit timestamps; clock skew and missed samples invalidate latency claims. Stop on overload. No hosted 50-client pass is claimed.

## Interview quick answers

- **How does a reconnecting client recover?** Match-global append-only sequence is committed with score/outbox; WS cursor replay verifies contiguity before ready/live. Redis is only a wakeup.
- **How is AI prevented from inventing statistics?** Authoritative scoring comes from persisted balls; commentary generation is constrained/validated against facts; Ask selects bounded intents and renders DB facts. No model output changes scores or points.
- **What breaks at 100,000 fans?** Single writer sets scoring pace; WS socket capacity, DB read/replay amplification, hot leaderboard aggregations and AI quota become limits. Horizontally scale hubs, control replay/read load, cache immutable history, and measure first.

See [architecture](../ARCHITECTURE.md), [AI usage](../AI_USAGE.md), [feature status](FEATURE_STATUS.md) and [detailed walkthrough](WALKTHROUGH.md) for trade-offs, evidence and remaining tests.
