# AI usage log — Krikbuzz Live

## Development assistance

ChatGPT assisted with architecture and database design, implementation planning, code generation/review, debugging, test development, deployment configuration, documentation and UX revisions. The project owner directed decisions, provided requirements and application feedback, created/configured cloud accounts, ran migrations/seeding and performed deployment and live checks. This is a qualitative log of observed project work, not a claim that every line was independently written or understood by one person; the owner should review the code and explain design decisions during the interview.

| Period | AI-assisted activity | Validation / evidence |
| --- | --- | --- |
| 21–27 Dec 2026 | Architecture, PostgreSQL schema, React/Express implementation, scoring/replay, prediction and chat logic, AI integration, tests and deployment preparation | Repository commits, migrations, unit/integration tests and historical audit docs |
| 27 Dec | Multi-provider cloud deployment adaptation after Azure free-account ineligibility; TLS/env troubleshooting | 35 migrations applied; fictional seed 10 teams / 180 players; API health and readiness observed |
| 27–29 Dec | Cloud transaction/realtime troubleshooting, Ask intent compatibility, richer commentary and batch retry, prediction refresh and responsive UI | User-observed WebSocket replay/live, HTTP 200 grounded Ask, four sampled fallback rows upgraded to AI within 30 seconds, client build and 13 frontend tests passed |
| 29 Dec | Documentation and evaluator handoff refresh | Repository documentation; live performance/coverage tests still pending |

## Runtime AI

Provider observed live: **AI Credits**, model `mistralai/mistral-nemo`; Gemini adapter exists as an alternative. Backend-only API keys. The application does not use AI to decide authoritative scores or award points.

| Feature | AI input | Output and safeguard |
| --- | --- | --- |
| Commentary | Recorded delivery facts and bounded match context, including names and score in the richer mode | Validated per-delivery text; invalid/missing responses leave a labelled factual fallback; workers update later without blocking scoring |
| Ask the Match | Fan question (English/Hindi) | Digit/enum classification: UNKNOWN, TOP_SCORER, CURRENT_SCORE, RUN_RATE, WICKETS. Server calculates the answer from recorded facts; no model-generated statistics |
| Chat moderation | User-submitted chat text | Allow/block classification before persistence. Abuse returns 422; unavailable/malformed provider output fails closed (503) |
| Innings summary | Recorded innings aggregates | Optional AI headline, summary and exactly three highlights; fallback when unavailable; disabled by default in initial cloud deployment |

Source: [AI implementation](server/src/ai), [cloud deployment](docs/MULTIPLATFORM_DEPLOYMENT.md). Feature-specific source labels are intentional: a factual fallback is not AI output and must not be counted as AI coverage.

### Capacity and cost

- Default cloud target: 2.5 s/delivery, up to 5 deliveries per batch, flush target 12.5 s. Ideal full batches at that cadence: about 6,912 requests per day before partial batches, retries, Ask and moderation.
- Owner's AI Credits dashboard screenshot on 29 December showed cumulative spend ₹16.51, 11,825 requests and 5.3M tokens; reported 7,340 requests on 28 December. This is a historical snapshot, not a live billing balance or forecast.
- Shared budget namespace, provider RPM/RPD and interactive reserves are controlled privately on Voroa/Railway. A request-count limit alone is not an INR spend cap.
- Track successful AI lines per committed delivery, oldest pending job, failure/retry rate, provider latency, token counts, actual cost and budget. A four-ball recovery sample does not prove complete per-ball coverage. Do not remove factual labels or bypass validation to improve reported metrics.

No private prompt content, provider secret, real chat text, passwords or tokens are included. Additional billable tests require the operator's permission and sufficient balance.
