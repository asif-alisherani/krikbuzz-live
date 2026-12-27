import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';

const secret = 'admin-users-test-secret-0123456789';

function setup({adminCountOverride = null} = {}) {
  const users = [
    {id: '11111111-1111-4111-8111-111111111111', email_normalized: 'admin@example.com', display_name: 'Admin One', role: 'ADMIN', is_active: true, avatar_url: null, deleted_at: null, failed_login_attempts: 0, account_locked_until: null, created_at: new Date('2026-01-01T00:00:00Z')},
    {id: '22222222-2222-4222-8222-222222222222', email_normalized: 'admin2@example.com', display_name: 'Admin Two', role: 'ADMIN', is_active: true, avatar_url: null, deleted_at: null, failed_login_attempts: 0, account_locked_until: null, created_at: new Date('2026-01-02T00:00:00Z')},
    {id: '33333333-3333-4333-8333-333333333333', email_normalized: 'fan@example.com', display_name: 'Fan One', role: 'FAN', is_active: true, avatar_url: null, deleted_at: null, failed_login_attempts: 2, account_locked_until: null, created_at: new Date('2026-01-03T00:00:00Z')},
    {id: '44444444-4444-4444-8444-444444444444', email_normalized: 'gone@example.com', display_name: 'Deleted fan', role: 'FAN', is_active: false, avatar_url: null, deleted_at: new Date('2026-02-01T00:00:00Z'), failed_login_attempts: 0, account_locked_until: null, created_at: new Date('2026-01-04T00:00:00Z')}
  ];
  const audits = [];
  const matches = (row, where) => {
    if (!where) return true;
    if (where.role && row.role !== where.role) return false;
    if (where.is_active !== undefined && row.is_active !== where.is_active) return false;
    if (where.OR) {
      const hit = where.OR.some(cond => {
        if (cond.email_normalized) return row.email_normalized.includes(cond.email_normalized.contains);
        if (cond.display_name) return row.display_name.toLowerCase().includes(cond.display_name.contains.toLowerCase());
        return false;
      });
      if (!hit) return false;
    }
    return true;
  };
  const db = {
    $queryRaw: async () => [{ok: 1}],
    user: {
      async findUnique({where}) { const u = users.find(x => x.id === where.id); return u ? {...u} : null; },
      async findMany({where, take, cursor, skip}) {
        let rows = users.filter(u => matches(u, where)).sort((a, b) => a.id.localeCompare(b.id));
        if (cursor) {
          const index = rows.findIndex(u => u.id === cursor.id);
          rows = index >= 0 ? rows.slice(index + (skip || 0)) : [];
        }
        return take ? rows.slice(0, take) : rows;
      },
      async update({where, data}) { const u = users.find(x => x.id === where.id); Object.assign(u, data); return u; },
      async count({where}) {
        if (adminCountOverride !== null && where?.role === 'ADMIN') return adminCountOverride;
        return users.filter(u => matches(u, where)).length;
      }
    },
    match: {async findMany() { return []; }, async findUnique() { return null; }},
    prediction: {async count() { return 7; }},
    chatMessage: {async count() { return 3; }},
    userReport: {async count({where}) { return where.reporter_id ? 2 : 5; }},
    adminAuditEvent: {async create({data}) { audits.push(data); return data; }}
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const app = createApp({db, redis, jwtSecret: secret, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  const tokenFor = user => jwt.sign({role: user.role}, secret, {algorithm: 'HS256', subject: user.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: `jti-${user.id}`});
  return {app, users, audits, adminToken: tokenFor(users[0]), fanToken: tokenFor(users[2])};
}

test('admin lists users with search, role and status filters', async () => {
  const {app, adminToken, fanToken} = setup();
  const all = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(all.status, 200);
  assert.equal(all.body.users.length, 4);
  assert.equal(all.body.users[0].email, 'admin@example.com');

  const fans = await request(app).get('/api/admin/users?role=FAN').set('Authorization', `Bearer ${adminToken}`);
  assert.deepEqual(fans.body.users.map(u => u.email), ['fan@example.com', 'gone@example.com']);

  const inactive = await request(app).get('/api/admin/users?status=false').set('Authorization', `Bearer ${adminToken}`);
  assert.deepEqual(inactive.body.users.map(u => u.email), ['gone@example.com']);
  assert.equal(inactive.body.users[0].deleted, true);

  const search = await request(app).get('/api/admin/users?search=ADMIN2').set('Authorization', `Bearer ${adminToken}`);
  assert.deepEqual(search.body.users.map(u => u.email), ['admin2@example.com']);

  const firstPage = await request(app).get('/api/admin/users?limit=2').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(firstPage.body.users.length, 2);
  assert.ok(firstPage.body.nextCursor);
  const secondPage = await request(app).get(`/api/admin/users?limit=2&cursor=${firstPage.body.nextCursor}`).set('Authorization', `Bearer ${adminToken}`);
  assert.equal(secondPage.body.users.length, 2);
  assert.equal(secondPage.body.nextCursor, null);

  const forbidden = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${fanToken}`);
  assert.equal(forbidden.status, 403);
  const badFilter = await request(app).get('/api/admin/users?role=ROOT').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(badFilter.status, 400);
});

test('admin user detail includes activity stats', async () => {
  const {app, users, adminToken} = setup();
  const res = await request(app).get(`/api/admin/users/${users[2].id}`).set('Authorization', `Bearer ${adminToken}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, 'fan@example.com');
  assert.equal(res.body.user.failedLoginAttempts, 2);
  assert.deepEqual(res.body.stats, {predictions: 7, chatMessages: 3, reportsSubmitted: 2, reportsAgainst: 5});
  const missing = await request(app).get('/api/admin/users/99999999-9999-4999-8999-999999999999').set('Authorization', `Bearer ${adminToken}`);
  assert.equal(missing.status, 404);
});

test('role change and deactivation are audited; self-modification is blocked', async () => {
  const {app, users, audits, adminToken} = setup();
  const fan = users[2];
  const promoted = await request(app).patch(`/api/admin/users/${fan.id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({role: 'ADMIN', reason: 'Promoting a trusted moderator'});
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.role, 'ADMIN');
  assert.equal(audits.at(-1).action, 'USER_ROLE_CHANGED');
  assert.equal(audits.at(-1).target_user_id, fan.id);

  const deactivated = await request(app).patch(`/api/admin/users/${fan.id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({isActive: false, reason: 'Suspending for repeated abuse'});
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.user.isActive, false);
  assert.equal(audits.at(-1).action, 'USER_DEACTIVATED');

  const self = await request(app).patch(`/api/admin/users/${users[0].id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({isActive: false, reason: 'Trying to deactivate myself'});
  assert.equal(self.status, 400);
  assert.equal(self.body.error.code, 'SELF_MODIFICATION');

  const deleted = await request(app).patch(`/api/admin/users/${users[3].id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({isActive: true, reason: 'Trying to revive a deleted account'});
  assert.equal(deleted.status, 400);

  const noChange = await request(app).patch(`/api/admin/users/${fan.id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({reason: 'No change requested here'});
  assert.equal(noChange.status, 400);
});

test('the last active administrator cannot be demoted or deactivated', async () => {
  const {app, users, adminToken} = setup({adminCountOverride: 1});
  const res = await request(app).patch(`/api/admin/users/${users[1].id}`).set('Authorization', `Bearer ${adminToken}`)
    .send({role: 'FAN', reason: 'Demoting the other admin account'});
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'LAST_ADMIN');
  assert.equal(users[1].role, 'ADMIN');
});
