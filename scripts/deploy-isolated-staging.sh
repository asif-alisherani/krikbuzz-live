#!/usr/bin/env bash
# Builds and starts the candidate stack, including migrations. Never run on production.
set -euo pipefail
[[ ${CONFIRM_ISOLATED_STAGING_DEPLOY:-} == yes && ${CONFIRM_BACKUP_AND_MIGRATION_PLAN:-} == yes ]] || { echo 'Explicit staging deployment and backup/migration approval required' >&2; exit 2; }
: "${DEPLOY_ENV_FILE:?Set protected environment file path}" "${STAGING_ORIGIN:?Set authorized HTTPS origin}"
[[ -f $DEPLOY_ENV_FILE ]] || { echo 'Environment file missing' >&2; exit 2; }
node --input-type=module -e 'const u=new URL(process.env.STAGING_ORIGIN);if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)process.exit(2)'
# This asserts a human-selected target; it cannot prove that a host or DB is isolated.
if grep -q 'REPLACE_WITH_' "$DEPLOY_ENV_FILE"; then echo 'Resolve deployment placeholders before starting' >&2; exit 2; fi
if ! grep -Fxq "APP_ORIGIN=${STAGING_ORIGIN%/}" "$DEPLOY_ENV_FILE"; then echo 'APP_ORIGIN does not match authorized staging origin' >&2; exit 2; fi
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
compose=(docker compose --env-file "$DEPLOY_ENV_FILE" -f compose.deploy.yml)
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build
# AI is intentionally not started by this script; enable its profile only after model/quota review.
echo 'Stack start requested. Run HTTPS smoke, AI and hosted acceptance separately; startup is not acceptance.'
