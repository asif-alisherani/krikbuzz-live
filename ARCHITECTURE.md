# Krikbuzz Live — architecture

Current deployment and design reference, 29 December 2026. The application simulates fictional matches; PostgreSQL is the authoritative event log, not a live sports provider.

## Deployment topology

```mermaid
flowchart LR
  Fan["Fan browser / PWA"] -->|HTTPS| Web["Vercel React frontend"]
  Web -->|REST rewrites /api| API["Voroa Express API"]
  Fan <-->|Direct WSS /ws| API
  API <-->|SQL over TLS| PG[("Aiven PostgreSQL")]
  API <-->|TLS pub/sub + limits| KV[("Aiven Valkey")]
  subgraph Railway["Railway worker service"]
    Sim["Simulator"]
    Out["Outbox dispatcher"]
    AI["AI commentary worker"]
  end
  Sim -->|Atomic delivery + outbox| PG
  Out -->|Durable outbox read| PG
  Out -->|Wakeups| KV
  AI <-->|Jobs + commentary updates| PG
  AI <-->|Budget coordination| KV
  AI -->|Batched factual input| Provider["AI Credits / Mistral Nemo"]
  API -->|Intent classification / moderation| Provider
```

DigitalPlat manages the API custom-domain DNS; the submitted frontend is the Vercel-generated URL. One API/hub instance is currently hosted. The separate admin frontend exists in the source but is not confirmed hosted; server-side admin-only routes enforce roles independently of UI. Optional push, AI innings summaries and visual/retention workers are not part of the active basic cloud process set.

## Data model

Logical relationships; actual names and SQL-only constraints are in [Prisma schema](server/prisma/schema.prisma) and [migrations](server/prisma/migrations/).

```mermaid
erDiagram
    MATCH ||--o{ MATCH_CYCLE : contains
    MATCH_CYCLE ||--o{ INNINGS : contains
    INNINGS ||--o{ OVER : contains
    OVER ||--o{ BALL : contains
    BALL ||--o| COMMENTARY : has
    INNINGS ||--o{ PLAYER_INNINGS_STAT : projects
    MATCH_CYCLE ||--o{ MATCH_LINEUP : snapshots
    TEAM ||--o{ PLAYER : has
    PLAYER ||--o{ MATCH_LINEUP : participates
    USER ||--o{ PREDICTION : makes
    OVER ||--o{ PREDICTION : settles
    USER ||--o{ CHAT_MESSAGE : sends
    MATCH_CYCLE ||--o{ CHAT_MESSAGE : scopes
    MATCH ||--o{ OUTBOX_EVENT : publishes
    MATCH_CYCLE ||--o{ CYCLE_LEADERBOARD_SNAPSHOT : freezes
```

- **Match:** public ID `demo`, increasing global sequence and current innings pointer. New cycles do not reset sequence.
- **Match cycle:** immutable fixture/team/lineup snapshots and recorded result. Five overs per innings is configurable, not a real cricket match claim.
- **Ball:** append-only delivery facts, legal-ball state, score projection and sequence. Wides/no-balls do not advance the legal delivery count.
- **Prediction:** unique fan/over participation with transactional window lock; settlement is 10/3/0 points; partial final overs may be void.
- **Commentary:** factual fallback immediately; AI update asynchronously if validated. Chat is cycle-scoped; fan role, rate limit and moderation precede insertion.
- **Outbox:** durable event intent committed with authoritative state; Redis is a notification transport, not a source of truth.
- **Result/history:** completed cycles freeze rankings and retain statistical snapshots; old legacy cycles use derived data rather than fabricated records.

## Delivery sequence

```mermaid
sequenceDiagram
  participant S as Simulator
  participant P as PostgreSQL
  participant O as Outbox worker
  participant R as Valkey
  participant H as WebSocket hub
  participant F as Fan
  S->>P: Transaction: lock match, append ball, update score, settle, outbox
  P-->>S: Commit
  O->>P: Claim committed outbox rows
  O->>R: Publish wakeup
  R-->>H: Wake up
  H->>P: Read next contiguous sequence from durable log
  H-->>F: Ball event
  F->>H: Reconnect with since=last contiguous seq
  H->>P: Replay missed balls in order
  H-->>F: Replay, then ready, then live
```

The hub serializes each client's pump, checks sequence continuity and periodically reconciles even if a Redis wakeup is lost. Slow clients reconnect from a cursor. A dedicated PostgreSQL advisory lock ensures only one simulator leader. Fan-out latency and replay are measured separately; the cloud target is <=3 seconds between committed balls and <=1 second live delivery to all 50 test clients. Hosted acceptance remains unmeasured.

AI generation is independent of the transaction above: the worker consumes durable commentary jobs, batches up to five delivery records by default and persists validated AI lines. The client can initially show factual fallback. Ask uses a bounded intent classifier and DB-derived answer; unsupported questions are refused. Details: [AI_USAGE.md](AI_USAGE.md).

## Security and reliability

- Server enforces authenticated fan/admin access; bcrypt password storage, JWT validation, session revocation/account lockout, rate limits, strict origin allowlists.
- Aiven service URIs and PostgreSQL CA stay on backend hosts. Cloud launcher validates PEM/secure URIs, uses strict TLS and bounded DB pools. No provider keys are exposed to the client.
- Separate process supervision and leader locks isolate the scoring path from AI latency; Redis failure can delay notifications and fail closed for rate-limited features. No destructive migration/reset on production.
- Provider errors, invalid AI output and quota depletion leave honest factual fallback/temporarily unavailable states; no fake AI provenance.

## Trade-offs and scale

| Choice | Benefit | Cost / open risk |
| --- | --- | --- |
| PostgreSQL transactional outbox | Consistent scoreboard, durable replay | More SQL round trips, DB load and storage growth |
| Single writer | Deterministic sequencing | Simulator throughput is bounded by one transaction path |
| Stateless native WS hubs | Can scale with Redis wakeups | Current hosting has one API instance; G1 unverified |
| Batch AI with factual fallback | Lower request overhead, no scoring block | Delayed AI lines, retry/backlog/provider coverage must be measured |
| Split cloud providers | Low initial resource cost, CDN frontend | Cross-region latency, limits, intermittent cold starts, connection pressure |
| PWA public scorecard cache | Offline access to last recorded score | Explicit stale label; no private responses cached |
| Fictional scoring heuristic | Repeatable, no feed licensing dependency | Not a calibrated prediction of real cricket; win probability disabled by default on cloud |

At larger scale, separate WS replicas behind a load balancer, bound replay load, cache immutable data and materialize expensive aggregates only after measuring them. Preserve database consistency and auth rather than trading them for latency. See [deployment runbook](docs/MULTIPLATFORM_DEPLOYMENT.md), [evaluator guide](docs/EVALUATOR_GUIDE.md) and [status](docs/FEATURE_STATUS.md).
