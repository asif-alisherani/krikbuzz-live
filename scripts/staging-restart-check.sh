#!/usr/bin/env bash
# Intentionally crashes the simulator container. Use ONLY an explicitly authorized isolated staging VM.
set -euo pipefail
[[ ${CONFIRM_DESTRUCTIVE_STAGING_FAILURE_TEST:-} == yes && ${STAGING_VM_ISOLATED:-} == yes ]] || { echo 'Refusing: explicit isolated staging and fault-injection confirmation required' >&2; exit 2; }
: "${DEPLOY_ENV_FILE:?Set protected env file path}" "${STAGING_ORIGIN:?Set authorized staging HTTPS origin}"
[[ -f $DEPLOY_ENV_FILE ]] || { echo 'Deployment environment file missing' >&2; exit 2; }
node --input-type=module -e 'const u=new URL(process.env.STAGING_ORIGIN);if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)process.exit(2)'
root=$(cd "$(dirname "$0")/.." && pwd); cd "$root"
seq_read(){ curl --fail --silent --show-error --max-time 8 "$STAGING_ORIGIN/api/matches/demo" | node -e 'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{try{const n=JSON.parse(s).seq;if(!Number.isSafeInteger(n)||n<0)process.exit(1);console.log(n)}catch{process.exit(1)}})'; }
before=$(seq_read); echo "Pre-fault sequence: $before"
compose=(docker compose --env-file "$DEPLOY_ENV_FILE" -f compose.deploy.yml)
"${compose[@]}" ps --status running --services | grep -qx simulator || { echo 'Simulator is not running' >&2; exit 1; }
echo 'Injecting simulator process failure on authorized staging...'
# Exit status may be nonzero because the exec process dies as the container stops.
"${compose[@]}" exec -T simulator sh -c 'kill -KILL 1' >/dev/null 2>&1 || true
for _ in $(seq 1 60); do
 if "${compose[@]}" ps --status running --services | grep -qx simulator; then
  current=$(seq_read 2>/dev/null || true)
  if [[ $current =~ ^[0-9]+$ ]] && ((current > before)); then echo "PASS: simulator restarted and sequence advanced to $current"; echo 'Still verify no sequence gaps, other workers, full cadence and replay independently.'; exit 0; fi
 fi
 sleep 2
done
echo 'FAIL: simulator restart or sequence advancement did not occur within 120 seconds' >&2; exit 1
