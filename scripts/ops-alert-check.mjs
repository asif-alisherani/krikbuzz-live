#!/usr/bin/env node
/**
 * Operations alert check: polls GET /api/admin/ops and forwards any alerts
 * to a webhook (Slack/Discord/generic JSON endpoint). Designed for cron or
 * a systemd timer, e.g. every 5 minutes:
 *
 *   OPS_ADMIN_TOKEN=... OPS_ALERT_WEBHOOK_URL=https://hooks.example.com/... \
 *     node scripts/ops-alert-check.mjs
 *
 * Environment:
 * - OPS_CHECK_URL (or BASE_URL): API origin, default http://127.0.0.1:3000
 * - OPS_ADMIN_TOKEN: admin Bearer token; alternatively OPS_ADMIN_EMAIL +
 *   OPS_ADMIN_PASSWORD are exchanged for a token at startup.
 * - OPS_ALERT_WEBHOOK_URL: optional; when set and alerts exist, a JSON
 *   payload {source, checkedAt, status, alerts} is POSTed there.
 * - --dry-run: print what would be sent, but do not POST.
 *
 * Exit codes: 0 = healthy, 1 = warnings, 2 = critical alerts, 3 = check failed.
 * Secrets (token, webhook URL) are never printed.
 */
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const baseUrl = (process.env.OPS_CHECK_URL || process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

async function adminToken() {
  if (process.env.OPS_ADMIN_TOKEN) return process.env.OPS_ADMIN_TOKEN;
  const email = process.env.OPS_ADMIN_EMAIL, password = process.env.OPS_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set OPS_ADMIN_TOKEN or OPS_ADMIN_EMAIL/OPS_ADMIN_PASSWORD');
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email, password})
  });
  if (!res.ok) throw new Error(`admin login failed (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.token) throw new Error('admin login response contained no token');
  return data.token;
}

try {
  const token = await adminToken();
  const res = await fetch(`${baseUrl}/api/admin/ops`, {headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'});
  if (!res.ok) throw new Error(`ops endpoint returned HTTP ${res.status}`);
  const snapshot = await res.json();
  const alerts = Array.isArray(snapshot.alerts) ? snapshot.alerts : [];
  console.log(`[ops-alert-check] status=${snapshot.status} checkedAt=${snapshot.checkedAt} alerts=${alerts.length}`);
  for (const alert of alerts) console.log(`  ${alert.severity.toUpperCase()} ${alert.code}${alert.service ? ` (${alert.service})` : ''}: ${alert.message}`);

  if (alerts.length) {
    const payload = {source: 'krikbuzz-ops-alert-check', checkedAt: snapshot.checkedAt, status: snapshot.status, alerts};
    const webhook = process.env.OPS_ALERT_WEBHOOK_URL;
    if (!webhook) {
      console.log('[ops-alert-check] OPS_ALERT_WEBHOOK_URL not set; alerts printed only.');
    } else if (dryRun) {
      console.log(`[ops-alert-check] dry-run: would POST ${alerts.length} alert(s) to the configured webhook.`);
    } else {
      const sent = await fetch(webhook, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
      console.log(`[ops-alert-check] webhook delivery ${sent.ok ? 'accepted' : `failed (HTTP ${sent.status})`}.`);
      if (!sent.ok) process.exitCode = 3;
    }
  }
  if (!process.exitCode) process.exitCode = alerts.some(a => a.severity === 'critical') ? 2 : alerts.length ? 1 : 0;
} catch (error) {
  console.error(`[ops-alert-check] check failed: ${error.message}`);
  process.exitCode = 3;
}
