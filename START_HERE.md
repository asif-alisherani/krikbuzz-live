# Start here

- **Judge or reviewer:** open the [live demo](https://krikbuzz-live-theta-gray.vercel.app/) and follow [the evaluator guide](docs/EVALUATOR_GUIDE.md).
- **Developer:** [README.md](README.md) and [LOCAL_SETUP.md](LOCAL_SETUP.md) explain setup, commands and safe disposable test databases.
- **Operator:** [multi-platform deployment](docs/MULTIPLATFORM_DEPLOYMENT.md), [cloud environment template](infra/cloud.env.example) and [security guidance](SECURITY.md).
- **Architecture interview:** [ARCHITECTURE.md](ARCHITECTURE.md), [AI_USAGE.md](AI_USAGE.md) and [walkthrough](docs/WALKTHROUGH.md).
- **What remains:** [feature status](docs/FEATURE_STATUS.md) distinguishes implemented functionality from verified hosted acceptance.

Never commit private .env files, passwords, JWT secrets, database URLs, API keys or certificates. The production URL is a split-origin frontend/API deployment; use the API origin for evaluator contract and WS tests. Avoid test scripts that write to production without authorization.

Older batch audits are historical. The 29 December status documents describe the current deployment and outstanding tests.
