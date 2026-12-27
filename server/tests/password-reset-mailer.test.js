import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {createApp} from '../src/app.js';
import {createMailer, resetLink} from '../src/auth/mailer.js';

const secret = 'password-reset-mailer-secret-0123456789';

test('resetLink builds the client reset URL without duplicate slashes', () => {
  assert.equal(resetLink('https://app.example.com/', 'tok123'), 'https://app.example.com/?reset=tok123');
  assert.equal(resetLink('https://app.example.com', 'tok123'), 'https://app.example.com/?reset=tok123');
});

test('mailer sends the reset email through the injected transport', async () => {
  const sent = [];
  const mailer = createMailer({
    env: {MAIL_FROM: 'KrikBuzz <ops@example.com>', APP_BASE_URL: 'https://fan.example.com/'},
    transport: {async sendMail(message) { sent.push(message); return {messageId: '1'}; }}
  });
  assert.equal(mailer.configured, true);
  const result = await mailer.sendPasswordReset({to: 'fan@example.com', token: 'abc123'});
  assert.deepEqual(result, {delivered: true});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'fan@example.com');
  assert.equal(sent[0].from, 'KrikBuzz <ops@example.com>');
  assert.match(sent[0].text, /https:\/\/fan\.example\.com\/\?reset=abc123/);
  assert.match(sent[0].text, /30 minutes/);
});

test('mailer without SMTP_URL is not configured and sends nothing', async () => {
  const mailer = createMailer({env: {}});
  assert.equal(mailer.configured, false);
  assert.deepEqual(await mailer.sendPasswordReset({to: 'fan@example.com', token: 'abc123'}), {delivered: false, reason: 'not_configured'});
});

function setup({mailer} = {}) {
  const users = [{id: '33333333-3333-4333-8333-333333333333', email_normalized: 'fan@example.com', display_name: 'Fan One', role: 'FAN', is_active: true, password_hash: 'x'}];
  const tokens = [];
  const db = {
    $queryRaw: async () => [{ok: 1}],
    $transaction: async callback => callback(db),
    user: {async findUnique({where}) { return users.find(u => u.email_normalized === where.email_normalized || u.id === where.id) || null; }},
    match: {async findMany() { return []; }, async findUnique() { return null; }},
    passwordResetToken: {
      async updateMany() { return {count: 0}; },
      async create({data}) { tokens.push(data); return data; },
      async findUnique() { return null; }
    }
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const app = createApp({db, redis, jwtSecret: secret, mailer, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  return {app, tokens};
}

test('request-reset emails the link, responds generically and never logs the token', async () => {
  const sent = [];
  const mailer = createMailer({env: {APP_BASE_URL: 'https://fan.example.com'}, transport: {async sendMail(m) { sent.push(m); }}});
  const {app, tokens} = setup({mailer});

  const logged = [];
  const originalWarn = console.warn, originalError = console.error, originalLog = console.log;
  console.warn = (...args) => logged.push(args.join(' '));
  console.error = (...args) => logged.push(args.join(' '));
  console.log = (...args) => logged.push(args.join(' '));
  let res;
  try {
    res = await request(app).post('/api/auth/request-reset').send({email: 'fan@example.com'});
  } finally {
    console.warn = originalWarn; console.error = originalError; console.log = originalLog;
  }

  assert.equal(res.status, 200);
  assert.match(res.body.message, /If an account exists/);
  assert.equal(tokens.length, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'fan@example.com');
  const tokenInLink = sent[0].text.match(/reset=([0-9a-f]{64})/)?.[1];
  assert.ok(tokenInLink, 'email contains a 64-hex reset token');
  for (const line of logged) assert.ok(!line.includes(tokenInLink), `token leaked to log: ${line}`);

  // Unknown email: same generic response, nothing sent.
  const unknown = await request(app).post('/api/auth/request-reset').send({email: 'nobody@example.com'});
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.body, res.body);
  assert.equal(sent.length, 1);
});

test('a failing mailer still returns the generic response (no enumeration, no 500)', async () => {
  const mailer = createMailer({transport: {async sendMail() { throw new Error('SMTP connection refused'); }}});
  const {app} = setup({mailer});
  const res = await request(app).post('/api/auth/request-reset').send({email: 'fan@example.com'});
  assert.equal(res.status, 200);
  assert.match(res.body.message, /If an account exists/);
});

test('without a mailer the endpoint still responds generically and creates the token record', async () => {
  const {app, tokens} = setup({});
  const res = await request(app).post('/api/auth/request-reset').send({email: 'fan@example.com'});
  assert.equal(res.status, 200);
  assert.equal(tokens.length, 1);
});
