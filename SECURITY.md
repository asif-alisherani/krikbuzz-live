# Security and responsible reporting

This project is a fictional cricket simulation. Do not use production data/credentials for tests.

## Report a vulnerability

Privately contact the repository owner through an existing trusted contact channel. Include the affected endpoint/component, steps to reproduce using disposable data, impact and a suggested mitigation if available. Do not file a public issue with tokens, keys, private data or an exploit that compromises the live demo. Do not attempt load, abuse or destructive testing without explicit operator authorization.

## Secrets

- Never commit .env, cloud.env, provider keys, JWT secrets, production PostgreSQL/Valkey connection strings, administrator passwords, private keys or backups.
- Example env files contain blank values/placeholders or local-only synthetic configuration. Generate unique credentials for each environment.
- Keep secrets at Voroa/Railway/Aiven or a private local secret directory. Vercel receives only public frontend origin configuration. Do not disable TLS verification.
- Use disposable accounts and isolated databases for automated tests. Provision a test administrator privately; no shared production administrator login is published.
- If a secret is accidentally committed, rotate/revoke it immediately; removing a line or rewriting history alone is insufficient. Review provider logs and coordinate any history rewriting separately, preserving evaluation history and repo availability.

## Design and limitations

Server-side role enforcement, password hashing, session revocation, account lockout, Redis rate limits, origin checks and TLS provide layered safeguards. Chat moderation fails closed. PostgreSQL is the authoritative store; destructive migrations and manual production data edits are prohibited in normal operation. Backups must be encrypted and verified in a disposable environment.

Dependency audits and scoped source scans cannot prove the absence of vulnerabilities or historical secrets. Before final acceptance, review **all refs and history** using a dedicated secret scanner and review any findings without exposing values. See [feature status](docs/FEATURE_STATUS.md) and [operations](docs/OPERATIONS.md) for outstanding work.
