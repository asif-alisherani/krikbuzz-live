import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';

const secret = 'reports-test-secret-0123456789abcdef';

function setup() {
  const users = [
    {id: '11111111-1111-4111-8111-111111111111', email_normalized: 'reporter@example.com', display_name: 'Reporter', role: 'FAN', is_active: true},
    {id: '22222222-2222-4222-8222-222222222222', email_normalized: 'target@example.com', display_name: 'Trouble', role: 'FAN', is_active: true},
    {id: '33333333-3333-4333-8333-333333333333', email_normalized: 'admin@example.com', display_name: 'Admin', role: 'ADMIN', is_active: true}
  ];
  const reports = [];
  const audits = [];
  let rid = 0;
  const db = {
    $queryRaw: async () => [{ok: 1}],
    user: {
      async findUnique({where}) { return users.find(u => u.id === where.id) || null; },
      async update({where, data}) { const u = users.find(x => x.id === where.id); Object.assign(u, data); return u; }
    },
    match: {async findMany() { return []; }},
    userReport: {
      async create({data}) {
        const r = {id: `44444444-4444-4444-8444-${String(++rid).padStart(12, '0')}`, status: 'OPEN', created_at: new Date(), updated_at: new Date(), ...data};
        reports.push(r);
        return r;
      },
      async findMany({where}) { return reports.filter(r => !where?.status || r.status === where.status); },
      async findUnique({where}) { return reports.find(r => r.id === where.id) || null; },
      async update({where, data}) { const r = reports.find(x => x.id === where.id); Object.assign(r, data); return r; }
    },
    adminAuditEvent: {async create({data}) { audits.push(data); return data; }}
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const app = createApp({db, redis, jwtSecret: secret, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  const tokenFor = user => jwt.sign({role: user.role}, secret, {algorithm: 'HS256', subject: user.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: `jti-${user.id}`});
  return {app, users, reports, audits, fanToken: tokenFor(users[0]), adminToken: tokenFor(users[2])};
}

test('fan can report another user; self-report and unknown target are rejected', async () => {
  const {app, users, reports, fanToken} = setup();
  const created = await request(app).post('/api/reports').set('Authorization', `Bearer ${fanToken}`)
    .send({targetUserId: users[1].id, chatMessageId: '55555555-5555-4555-8555-555555555555', reason: 'HARASSMENT', details: 'spammy'});
  assert.equal(created.status, 201);
  assert.equal(created.body.report.status, 'OPEN');
  assert.equal(reports.length, 1);
  assert.equal(reports[0].reporter_id, users[0].id);

  const self = await request(app).post('/api/reports').set('Authorization', `Bearer ${fanToken}`)
    .send({targetUserId: users[0].id, reason: 'OTHER'});
  assert.equal(self.status, 400);

  const ghost = await request(app).post('/api/reports').set('Authorization', `Bearer ${fanToken}`)
    .send({targetUserId: '99999999-9999-4999-8999-999999999999', reason: 'SPAM'});
  assert.equal(ghost.status, 404);

  const badReason = await request(app).post('/api/reports').set('Authorization', `Bearer ${fanToken}`)
    .send({targetUserId: users[1].id, reason: 'RUDE'});
  assert.equal(badReason.status, 400);
});

test('admin lists reports with names and updates status with an audit event', async () => {
  const {app, users, reports, audits, fanToken, adminToken} = setup();
  await request(app).post('/api/reports').set('Authorization', `Bearer ${fanToken}`)
    .send({targetUserId: users[1].id, reason: 'SPAM'});
  const forbidden = await request(app).get('/api/admin/reports').set('Authorization', `Bearer ${fanToken}`);
  assert.equal(forbidden.status, 403);

  const list = await request(app).get('/api/admin/reports').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(list.status, 200);
  assert.equal(list.body.reports.length, 1);
  assert.equal(list.body.reports[0].reporterName, 'Reporter');
  assert.equal(list.body.reports[0].targetName, 'Trouble');

  const id = reports[0].id;
  const patched = await request(app).patch(`/api/admin/reports/${id}`).set('Authorization', `Bearer ${adminToken}`).send({status: 'ACTIONED'});
  assert.equal(patched.status, 200);
  assert.equal(patched.body.report.status, 'ACTIONED');
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'REPORT_ACTIONED');
  assert.equal(audits[0].target_user_id, users[1].id);

  const missing = await request(app).patch('/api/admin/reports/66666666-6666-4666-8666-666666666666').set('Authorization', `Bearer ${adminToken}`).send({status: 'OPEN'});
  assert.equal(missing.status, 404);
  const badStatus = await request(app).get('/api/admin/reports?status=NOPE').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(badStatus.status, 400);
});
