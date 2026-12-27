import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';
import {evaluateOpsAlerts, opsThresholds} from '../src/admin/ops.js';

const secret = 'admin-ops-test-secret-0123456789';

const healthySnapshot = () => ({
  database: {ok: true, sizeBytes: 12345678},
  redis: {ok: true, latencyMs: 2},
  queues: {outboxPending: 3, commentaryPending: 1, commentaryFailed: 0, pushPending: 0},
  services: {
    simulator: {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null},
    outbox: {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null},
    'ai-worker': {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null},
    push: {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null},
    retention: {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null}
  }
});

test('evaluateOpsAlerts: healthy snapshot has no alerts; breaches and missing heartbeats warn', () => {
  const thresholds = {outboxPending: 10, commentaryPending: 5, commentaryFailed: 2};
  assert.deepEqual(evaluateOpsAlerts(healthySnapshot(), thresholds), []);

  const breached = healthySnapshot();
  breached.queues.outboxPending = 999;
  breached.queues.commentaryFailed = 7;
  breached.services.push = null;
  breached.services.outbox = {state: 'degraded', lastHeartbeat: new Date().toISOString(), lastError: {code: 'X', at: new Date().toISOString()}};
  const alerts = evaluateOpsAlerts(breached, thresholds);
  assert.deepEqual(alerts.map(a => a.code).sort(), ['COMMENTARY_FAILURES', 'OUTBOX_BACKLOG', 'SERVICE_DEGRADED', 'SERVICE_HEARTBEAT_MISSING']);
  assert.ok(alerts.every(a => a.severity === 'warn'));

  const down = healthySnapshot();
  down.database.ok = false;
  down.redis.ok = false;
  const critical = evaluateOpsAlerts(down, thresholds);
  assert.deepEqual(critical.map(a => a.code), ['DATABASE_UNAVAILABLE', 'REDIS_UNAVAILABLE']);
  assert.ok(critical.every(a => a.severity === 'critical'));

  const mismatch = healthySnapshot();
  mismatch.expected = {mode: 'competition', simulatorPolicyVersion: 3};
  mismatch.services.simulator = {state: 'observed', lastHeartbeat: new Date().toISOString(), lastError: null, mode: 'development', simulator: {state: 'active', policyVersion: 2, mode: 'development'}};
  mismatch.services.outbox = {...mismatch.services.outbox, mode: 'competition'};
  const mismatchAlerts = evaluateOpsAlerts(mismatch, thresholds);
  assert.ok(mismatchAlerts.some(a => a.code === 'SERVICE_MODE_MISMATCH' && a.service === 'simulator'));
  assert.ok(!mismatchAlerts.some(a => a.code === 'SERVICE_MODE_MISMATCH' && a.service === 'outbox'));
  assert.ok(mismatchAlerts.some(a => a.code === 'SERVICE_POLICY_VERSION_MISMATCH'));

  assert.deepEqual(opsThresholds({}), {outboxPending: 1000, commentaryPending: 500, commentaryFailed: 50});
  assert.equal(opsThresholds({OPS_OUTBOX_ALERT_THRESHOLD: '25'}).outboxPending, 25);
  assert.equal(opsThresholds({OPS_OUTBOX_ALERT_THRESHOLD: '-1'}).outboxPending, 1000);
});

function setup({heartbeats = true, failDatabase = false} = {}) {
  const users = [
    {id: '11111111-1111-4111-8111-111111111111', email_normalized: 'admin@example.com', display_name: 'Admin One', role: 'ADMIN', is_active: true},
    {id: '33333333-3333-4333-8333-333333333333', email_normalized: 'fan@example.com', display_name: 'Fan One', role: 'FAN', is_active: true}
  ];
  const db = {
    async $queryRaw(strings) {
      const sql = Array.isArray(strings) ? strings.join(' ') : String(strings);
      if (sql.includes('pg_database_size')) {
        if (failDatabase) throw new Error('connection lost');
        return [{size_bytes: 73400320n}];
      }
      if (sql.includes('push_deliveries')) return [{n: 4}];
      return [{ok: 1}];
    },
    user: {async findUnique({where}) { return users.find(u => u.id === where.id) || null; }},
    match: {async findMany() { return []; }, async findUnique() { return null; }},
    outboxEvent: {async count() { return 12; }},
    commentary: {async count({where}) { return where.ai_job_status === 'PENDING' ? 6 : 1; }},
    winProbabilityCalibration: {async findFirst() { return {created_at: new Date('2026-12-20T00:00:00Z'), sample_size: 640}; }}
  };
  const redis = {
    isReady: true,
    async ping() { return 'PONG'; },
    async get(key) {
      if (!heartbeats) return null;
      const service = key.split(':').at(-1);
      return JSON.stringify({service, updatedAt: new Date().toISOString(), result: 'ok', lastError: null});
    }
  };
  const app = createApp({db, redis, jwtSecret: secret, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  const tokenFor = user => jwt.sign({role: user.role}, secret, {algorithm: 'HS256', subject: user.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: `jti-${user.id}`});
  return {app, adminToken: tokenFor(users[0]), fanToken: tokenFor(users[1])};
}

test('GET /api/admin/ops returns a healthy snapshot without secrets', async () => {
  const {app, adminToken, fanToken} = setup();
  const res = await request(app).get('/api/admin/ops').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
  assert.deepEqual(res.body.alerts, []);
  assert.equal(res.body.database.ok, true);
  assert.equal(res.body.database.sizeBytes, 73400320);
  assert.equal(res.body.redis.ok, true);
  assert.deepEqual(res.body.queues, {outboxPending: 12, commentaryPending: 6, commentaryFailed: 1, pushPending: 4});
  assert.equal(res.body.services.simulator.state, 'observed');
  assert.equal(res.body.calibration.sampleSize, 640);
  assert.equal(typeof res.body.ai.provider, 'string');
  assert.ok(res.body.ai.budget && typeof res.body.ai.budget.rpm === 'number');
  const serialized = JSON.stringify(res.body);
  assert.ok(!serialized.includes('apiKey'), 'AI api key field must never be exposed');
  assert.ok(!/sk-[A-Za-z0-9]/.test(serialized), 'no key material in ops snapshot');

  const forbidden = await request(app).get('/api/admin/ops').set('Authorization', `Bearer ${fanToken}`);
  assert.equal(forbidden.status, 403);
  const anonymous = await request(app).get('/api/admin/ops');
  assert.equal(anonymous.status, 401);
});

test('GET /api/admin/ops degrades (does not fail) when heartbeats or the database are missing', async () => {
  const noHeartbeats = setup({heartbeats: false});
  const res = await request(noHeartbeats.app).get('/api/admin/ops').set('Authorization', `Bearer ${noHeartbeats.adminToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'degraded');
  assert.ok(res.body.alerts.filter(a => a.code === 'SERVICE_HEARTBEAT_MISSING').length >= 4);

  const dbDown = setup({failDatabase: true});
  const res2 = await request(dbDown.app).get('/api/admin/ops').set('Authorization', `Bearer ${dbDown.adminToken}`);
  assert.equal(res2.status, 200);
  assert.equal(res2.body.database.ok, false);
  assert.equal(res2.body.status, 'critical');
  assert.ok(res2.body.alerts.some(a => a.code === 'DATABASE_UNAVAILABLE' && a.severity === 'critical'));
});
