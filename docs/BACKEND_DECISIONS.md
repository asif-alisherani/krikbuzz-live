# Krikbuzz Live — Finalized Backend Decisions

## Simulation

- Five overs per innings, configurable in the database; this is a product design decision, not an official requirement.
- Two teams, two innings, one simulated delivery every 2.5 seconds. Include legal deliveries, wides, no-balls, boundaries and wickets.
- Start a new cycle after each match. The public match ID remains `demo` and its ball sequence never resets.
- PostgreSQL is authoritative; commit scores and outbox records before broadcasting.

## Access policy

| Capability | Guest | Fan | Admin |
|---|---|---|---|
| Scoreboard, scorecard, commentary, leaderboard, read chat | Yes | Yes | Yes |
| Ask the Match | Yes, rate limited | Yes, rate limited | Yes, rate limited |
| Submit predictions, send chat, personal prediction history | No | Yes | No |
| Admin dashboard and simulator controls | No | No | Yes |

Public signup creates fans only. Admins remain separate from fans; role checks must be enforced by the backend.

## Mandatory external contract

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public |
| POST | `/api/auth/signup` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/matches` | Public |
| GET | `/api/matches/:id/balls?since=<seq>` | Public |
| POST | `/api/matches/:id/predictions` | Fan |
| GET | `/api/matches/:id/leaderboard` | Public |
| POST | `/api/matches/:id/chat` | Fan |
| POST | `/api/matches/:id/ask` | Public |
| POST | `/api/matches/:id/simulate` | Admin |
| WebSocket | `/ws?matchId=<id>&since=<seq>` | Public |

- Health response: `{"status":"ok"}`.
- Signup/login: `{"token":"...","user":{...}}`.
- Ball history: `{"balls":[...]}`.
- WebSocket ball events: JSON with `type: "ball"` and increasing integer `seq`.
- Prediction input: `innings`, `over`, `bucket` (`0-5`, `6-10`, `11+`).
- Ask input: `question`; response: `{"answer":"..."}`.
- Abusive chat: HTTP 422. Protected endpoints use bearer tokens.
- Additional endpoints may be added without changing mandatory contracts.

The original full contest statement is currently unavailable. This is a conversation-derived partial contract summary, not independently verified against the original or official evaluator; no missing details are assumed.


## Reported acceptance targets (original full statement pending)

- Always-live simulator: at least one delivery every 3 seconds; the chosen 2.5-second cadence is our target, not a proven operational guarantee.
- Correct persisted delivery sequence, legal-ball overs, score, wickets and run rate.
- Fan-out of every ball to every client within 1 second in the 50-client live-link test; ordered replay of all missed balls before live delivery. Must be measured, not assumed.
- Prediction locking, 10/3 scoring, uniqueness and live leaderboard.
- Match chat, 5 messages per 10 seconds, AI moderation and HTTP 422 for abuse.
- One line of AI-generated commentary for every ball, based only on ball data, without blocking the live feed. Deterministic fallback is useful during outages but does not by itself meet the AI-generated coverage requirement.
- Match-grounded Ask answers with refusal when the data cannot answer.
- Responsive mobile UI, loading/empty/error states and keyboard/screen-reader basics.
- G1: two WebSocket hub instances with Redis pub/sub. G2: AI innings summary with three highlights.
- Optional bonus: wicket push, offline scorecard PWA, voice Ask.

The statement does not specify all detail (e.g. API error schemas or exact prediction window timing). Keep explicitly documented design choices separate from official requirements.
