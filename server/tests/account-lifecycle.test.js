import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import {createApp} from '../src/app.js';
import {accountLocked, hashResetToken, tokenStale, LOCKOUT_THRESHOLD} from '../src/auth/lifecycle.js';

const secret = 'account-lifecycle-test-secret-0123456789';

function setup() {
  const users = [];
  const resets = [];
  const revocations = [];
  const attempts = [];
  let uid = 0, rid = 0;
  const applyUpdate = (row, data) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in v) row[k] = (row[k] ?? 0) + v.increment;
      else if (v && typeof v === 'object' && 'decrement' in v) row[k] = (row[k] ?? 0) - v.decrement;
      else row[k] = v;
    }
    return row;
  };
  const db = {
    $queryRaw: async () => [{ok: 1}],
    $transaction: async fn => fn(db),
    user: {
      async create({data}) {
        if (users.some(u => u.email_normalized === data.email_normalized)) { const e = new Error(); e.code = 'P2002'; throw e; }
        const u = {id: `00000000-0000-4000-8000-${String(++uid).padStart(12, '0')}`, is_active: true, failed_login_attempts: 0, account_locked_until: null, tokens_valid_after: null, password_changed_at: new Date(), avatar_url: null, ...data};
        users.push(u);
        return u;
      },
      async findUnique({where}) {
        return users.find(u => (where.id && u.id === where.id) || (where.email_normalized && u.email_normalized === where.email_normalized)) || null;
      },
      async update({where, data}) {
        const u = users.find(x => x.id === where.id);
        if (!u) throw Error('user not found');
        return applyUpdate(u, data);
      }
    },
    match: {async findMany() { return []; }},
    passwordResetToken: {
      async create({data}) { const r = {id: `reset-${++rid}`, used_at: null, ...data}; resets.push(r); return r; },
      async findUnique({where}) { return resets.find(r => r.token_hash === where.token_hash) || null; },
      async update({where, data}) { const r = resets.find(x => x.id === where.id); if (r) applyUpdate(r, data); return r; },
      async updateMany({where, data}) { let n = 0; for (const r of resets) if (r.user_id === where.user_id && r.used_at === null) { applyUpdate(r, data); n++; } return {count: n}; }
    },
    userSessionRevocation: {
      async create({data}) { revocations.push(data); return data; },
      async findUnique({where}) { return revocations.find(r => r.jti === where.jti) || null; }
    },
    loginAttempt: {async create({data}) { attempts.push(data); return data; }},
    fanAvatar: {async deleteMany() { return {count: 0}; }}
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const authLimiter = async () => ({allowed: true, retryAfter: 0});
  const sentMail = [];
  const mailer = {configured: true, async sendPasswordReset({to, token}) { sentMail.push({to, token}); return {delivered: true}; }};
  const app = createApp({db, redis, jwtSecret: secret, authLimiter, mailer});
  return {app, users, resets, revocations, attempts, db, sentMail};
}

const oldTokenFor = (user, role = 'FAN') => jwt.sign(
  {role, iat: Math.floor(Date.now() / 1000) - 3600},
  secret,
  {algorithm: 'HS256', subject: user.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: `old-${user.id}`}
);

async function signupUser(app, email = 'fan@example.com', password = 'password-123') {
  const res = await request(app).post('/api/auth/signup').send({email, name: 'Test Fan', password});
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

test('lifecycle helpers: lockout window, token staleness, reset hash', () => {
  const user = {account_locked_until: new Date(Date.now() + 1000)};
  assert.equal(accountLocked(user), true);
  assert.equal(accountLocked({account_locked_until: new Date(Date.now() - 1000)}), false);
  assert.equal(accountLocked({}), false);
  const changed = new Date();
  assert.equal(tokenStale({password_changed_at: changed}, {iat: Math.floor(Date.now() / 1000) - 10}), true);
  assert.equal(tokenStale({password_changed_at: changed}, {iat: Math.floor(Date.now() / 1000)}), false);
  assert.equal(tokenStale({tokens_valid_after: new Date(Date.now() + 5000)}, {iat: Math.floor(Date.now() / 1000)}), true);
  assert.equal(tokenStale({}, {iat: 1}), false);
  assert.equal(tokenStale({}, {}), false);
  assert.match(hashResetToken('abc'), /^[0-9a-f]{64}$/);
  assert.equal(hashResetToken('abc'), hashResetToken('abc'));
  assert.notEqual(hashResetToken('abc'), hashResetToken('abd'));
  assert.equal(LOCKOUT_THRESHOLD, 5);
});

test('login lockout: five failures lock the account, correct password still 423 until expiry', async () => {
  const {app, users} = setup();
  await signupUser(app);
  for (let i = 0; i < 5; i++) {
    const res = await request(app).post('/api/auth/login').send({email: 'fan@example.com', password: 'wrong-password'});
    assert.equal(res.status, 401, `attempt ${i + 1}`);
  }
  assert.equal(users[0].failed_login_attempts, 5);
  assert.ok(users[0].account_locked_until > new Date());
  const locked = await request(app).post('/api/auth/login').send({email: 'fan@example.com', password: 'password-123'});
  assert.equal(locked.status, 423);
  assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED');
  users[0].account_locked_until = new Date(Date.now() - 1000);
  const ok = await request(app).post('/api/auth/login').send({email: 'fan@example.com', password: 'password-123'});
  assert.equal(ok.status, 200);
  assert.equal(users[0].failed_login_attempts, 0);
});

test('logout revokes the presented token jti', async () => {
  const {app} = setup();
  const {token} = await signupUser(app);
  const out = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`).send({});
  assert.equal(out.status, 200);
  const after = await request(app).get('/api/auth/session').set('Authorization', `Bearer ${token}`);
  assert.equal(after.status, 401);
});

test('change password: wrong current is 401, success invalidates earlier tokens', async () => {
  const {app, users} = setup();
  const {token, user} = await signupUser(app);
  const stale = oldTokenFor(user);
  const bad = await request(app).post('/api/auth/change-password').set('Authorization', `Bearer ${token}`)
    .send({currentPassword: 'nope-nope', newPassword: 'new-password-9'});
  assert.equal(bad.status, 401);
  const good = await request(app).post('/api/auth/change-password').set('Authorization', `Bearer ${token}`)
    .send({currentPassword: 'password-123', newPassword: 'new-password-9'});
  assert.equal(good.status, 200);
  const staleUse = await request(app).get('/api/auth/session').set('Authorization', `Bearer ${stale}`);
  assert.equal(staleUse.status, 401);
  assert.ok(users[0].password_hash);
  const relogin = await request(app).post('/api/auth/login').send({email: 'fan@example.com', password: 'new-password-9'});
  assert.equal(relogin.status, 200);
});

test('logout-all invalidates other sessions', async () => {
  const {app, users} = setup();
  const {token, user} = await signupUser(app);
  const other = oldTokenFor(user);
  const res = await request(app).post('/api/auth/logout-all').set('Authorization', `Bearer ${token}`).send({});
  assert.equal(res.status, 200);
  const use = await request(app).get('/api/auth/session').set('Authorization', `Bearer ${other}`);
  assert.equal(use.status, 401);
  assert.ok(users[0].tokens_valid_after);
});

test('password reset: enumeration-safe request, single-use token, new password works', async () => {
  const {app, resets, sentMail} = setup();
  await signupUser(app);
  const unknown = await request(app).post('/api/auth/request-reset').send({email: 'ghost@example.com'});
  assert.equal(unknown.status, 200);
  assert.equal(resets.length, 0);

  const known = await request(app).post('/api/auth/request-reset').send({email: 'fan@example.com'});
  assert.equal(known.status, 200);
  assert.equal(unknown.body.message, known.body.message);
  assert.equal(resets.length, 1);
  assert.equal(sentMail.length, 1, 'reset token should be delivered by email via the mailer');
  assert.equal(sentMail[0].to, 'fan@example.com');
  const token = sentMail[0].token;
  assert.equal(resets[0].token_hash, hashResetToken(token));

  const bad = await request(app).post('/api/auth/reset-password').send({token: '0'.repeat(64), newPassword: 'reset-pass-123'});
  assert.equal(bad.status, 400);
  const good = await request(app).post('/api/auth/reset-password').send({token, newPassword: 'reset-pass-123'});
  assert.equal(good.status, 200);
  const reuse = await request(app).post('/api/auth/reset-password').send({token, newPassword: 'reset-pass-456'});
  assert.equal(reuse.status, 400);
  const login = await request(app).post('/api/auth/login').send({email: 'fan@example.com', password: 'reset-pass-123'});
  assert.equal(login.status, 200);
});

test('profile edit updates display name', async () => {
  const {app, users} = setup();
  const {token} = await signupUser(app);
  const res = await request(app).patch('/api/auth/profile').set('Authorization', `Bearer ${token}`).send({displayName: 'Renamed Fan'});
  assert.equal(res.status, 200);
  assert.equal(res.body.user.name, 'Renamed Fan');
  assert.equal(users[0].display_name, 'Renamed Fan');
});

test('account deletion anonymizes the row and kills login', async () => {
  const {app, users} = setup();
  const {token} = await signupUser(app);
  const bad = await request(app).delete('/api/auth/account').set('Authorization', `Bearer ${token}`).send({password: 'wrong-password'});
  assert.equal(bad.status, 401);
  const good = await request(app).delete('/api/auth/account').set('Authorization', `Bearer ${token}`).send({password: 'password-123'});
  assert.equal(good.status, 200);
  assert.equal(users[0].is_active, false);
  assert.equal(users[0].display_name, 'Deleted fan');
  assert.match(users[0].email_normalized, /^deleted-/);
  assert.ok(users[0].deleted_at);
  const login = await request(app).post('/api/auth/login').send({email: users[0].email_normalized, password: 'password-123'});
  assert.equal(login.status, 401);
});
