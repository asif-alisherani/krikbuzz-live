# Feature status — 29 December 2026

This is an implementation and verification matrix, not the official evaluator results. Based on the recorded contest requirements in [BACKEND_DECISIONS.md](BACKEND_DECISIONS.md) and [WALKTHROUGH.md](WALKTHROUGH.md); full verbatim original statement should be supplied for exact tool-name and rubric validation.

| Requirement | Implementation / evidence | Outstanding |
| --- | --- | --- |
| M1 auth and roles | JWT, bcrypt, server-side fan/admin checks; local tests, admin provisioned on cloud | Full hosted auth, negative role tests and dedicated test-admin access |
| M2 scoring and continuous simulation | PostgreSQL immutable ball sequence, fictional fixtures; cloud migrations/seed and live commits observed | Sustained <=3 s committed cadence, particularly innings/cycle transitions; historical ~5.5 s gaps |
| M3 realtime and replay | WebSocket connected, replay ready at seq 71; another observed sample live seq 107–109; local 50-client run received 900/900 | Hosted 50 simultaneous clients, every active client's ball within 1 s, no gaps/duplicates, reconnect test |
| M4 predictions | One per over, server lock and 10/3/0 scoring; fan submission observed after polling fix | Live duplicate/locked/settled and leaderboard contract |
| M5 chat and moderation | Authenticated cycle chat, Redis 5 messages/10 s; AI moderation before insert; user reported working | Hosted rate-limit, abuse 422 and no broadcast; provider availability |
| M6a commentary | AI and factual fallback; four tracked fallback rows later returned AI; richer per-ball copy and batching | All balls AI coverage, queue age, retry failure and cost; UI update under weak connectivity |
| M6b grounded Ask | HTTP 200 top-scorer answer after classifier fix; fact rendering and refusal implemented | Hosted unsupported/refusal and each supported intent, exact original tool-name verification |
| M7 product quality | Responsive style pass, shared navigation, i18n, error/loading states; client build and 13 frontend tests passed | Physical devices, screen readers, full EN/HI and cross-browser acceptance |
| G1 two hubs | Shared Redis + durable replay implemented and local two-hub diagnostics | One hosted API instance; second hub/load balancer and cross-instance test pending |
| G2 AI innings summary | AI summary and three highlights implemented; factual fallback available | Enable quota-confirmed summary generation and verify live output |
| Bonus wicket push | VAPID subscription and push worker implemented | Cloud launcher does not start push; enable only with validated credentials/consent and test actual devices |
| Bonus offline PWA | Manifest and public scorecard cache implemented; earlier local Chromium test | Live offline install/privacy/update testing |
| Bonus voice Ask | Browser speech recognition integrated | Hosted microphone browser/device test |

Additional features include match archive, teams and player profiles, leaderboard filters, user prediction history, virtual XP, fan polls, account security, abuse reporting and local administration. These do not substitute for the required tested features.

## Evidence and release gates

- Observed 27 Dec: fresh cloud PostgreSQL database `krikbuzz_prod` initialized with 35 migrations, 10 fictional teams/180 players; admin provisioned. Health reported OK and readiness ready.
- Observed 27–29 Dec: WebSocket replay then live ball delivery; Ask HTTP 200; AI commentary and recovery sample; user confirmed chat/predictions working. These are bounded observations, not a load-test report.
- UI revision `5cae8f5`: production frontend build and 13 frontend tests passed separately; Vercel served updated CSS. Physical-device/admin visual testing was not performed.
- GitHub Actions [run 69](https://github.com/asif-alisherani/krikbuzz-live/actions/runs/52461817475) for that revision: **258 passed, 4 failed, 0 skipped** server tests. The four failures concerned development supervisor readiness/recovery/worker request executor/ledger. Build and browser steps were skipped following that failure. Do not claim current hosted CI green.
- Public repo and submitted frontend exist. Keep availability through 31 Jan 2027; monitor provider limits, disk growth, connectivity and costs. Exact signed submission checklist and official evaluator result are not repository evidence.
- Test logins: self-service disposable fan registration; private dedicated tester admin must be provided securely if required, never publish production admin credentials.
- Current default-branch synchronization should retain history; deployment branch remains the provider-tracked branch. Confirm the GitHub Actions result after any subsequent change.

## Priorities

1. Measure production cadence and 50-client fan-out, with authorization and a synchronized test clock.
2. Run hosted contract check (creates disposable fan/messages and may incur AI spend) and record uncovered assertions.
3. Verify every-ball AI coverage, supported/unsupported Ask and moderation. Review actual provider budget and queue health.
4. Fix failing supervisor CI cases without disabling tests or weakening admin safeguards; rerun complete workflow.
5. Verify optional summary/push, offline and voice, and actual device accessibility.
6. Complete secret-history review and restore/uptime monitoring. Do not delete evaluation data to fit free quotas.
