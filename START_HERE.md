# Krikbuzz Live — test build

Start with `LOCAL_SETUP.md` for local development or `docs/AZURE_CONTEST_RUNBOOK.md` for a separately authorized Ubuntu/Azure staging setup. Configure your own private `.env`; the archive does not include secrets or installed dependencies. Do not put secrets into chat or source control. AI and push need separate configuration and authorization; keep AI disabled until model and quota are confirmed. Review backup and migration instructions before using existing data.

`docs/ACCEPTANCE_CHECKLIST.md` gives the remaining real-device, screen-reader, Hindi review and combined-journey procedures; `docs/REMAINING_WORK.md` records results and limitations. The official contest statement is still needed. Local tests and mocked UI tests do not establish hosted readiness.

To repeat the mocked browser journey with the Vite development client running at localhost:5173, install Python Playwright and its browser and system dependencies as appropriate, then run:

```sh
python scripts/test-combined-journey-ui.py
python scripts/test-hindi-accessibility-ui.py
# On an adequately provisioned host:
BROWSER=firefox python scripts/test-hindi-accessibility-ui.py
BROWSER=webkit python scripts/test-hindi-accessibility-ui.py
```

These use synthetic mocked APIs and do not test a real screen reader, push device, provider, or end-to-end backend. See the acceptance checklist for the real checks. Python test dependencies are separate from `npm ci` and are described in the CI workflow.

Latest local hardening evidence and remaining release gates: `docs/LOCAL_HARDENING_RESULTS.md`. The supervisor and isolated database-grant example are not production deployment instructions.

**Testing handoff:** See `docs/FINAL_PROJECT_AUDIT.md` for current test results, known gaps and safety boundaries. The supplied Compose web image does not serve the separate admin frontend; use the local admin instructions for testing.
