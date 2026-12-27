import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';

const secret = 'prediction-limiter-secret-0123456789';

function setup({predictionLimiter} = {}) {
  const users = [
    {id: '11111111-1111-4111-8111-111111111111', email_normalized: 'admin@example.com', display_name: 'Admin One', role: 'ADMIN', is_active: true},
    {id: '33333333-3333-4333-8333-333333333333', email_normalized: 'fan@example.com', display_name: 'Fan One', role: 'FAN', is_active: true}
  ];
  const tx = {
    async $queryRaw() { return []; },
    match: {async findUnique() { return null; }}
  };
  const db = {
    $queryRaw: async () => [{ok: 1}],
    $transaction: async callback => callback(tx),
    user: {async findUnique({where}) { const u = users.find(x => x.id === where.id); return u ? {...u} : null; }},
    match: {async findMany() { return []; }, async findUnique() { return null; }}
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const app = createApp({db, redis, jwtSecret: secret, predictionLimiter, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  const fan = users[1];
  const fanToken = jwt.sign({role: 'FAN'}, secret, {algorithm: 'HS256', subject: fan.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: 'jti-fan'});
  return {app, fanToken};
}

const body = {innings: 1, over: 1, bucket: 'MID'};
const url = '/api/matches/demo/predictions';

test('prediction attempts beyond the limit get 429 with Retry-After before hitting the DB', async () => {
  const seen = [];
  const {app, fanToken} = setup({predictionLimiter: async userId => { seen.push(userId); return {allowed: false, retryAfter: 42}; }});
  const res = await request(app).post(url).set('Authorization', `Bearer ${fanToken}`).send(body);
  assert.equal(res.status, 429);
  assert.equal(res.body.error.code, 'RATE_LIMITED');
  assert.equal(res.headers['retry-after'], '42');
  assert.deepEqual(seen, ['33333333-3333-4333-8333-333333333333']);
});

test('a failing limiter fails closed with 503', async () => {
  const {app, fanToken} = setup({predictionLimiter: async () => { throw new Error('redis down'); }});
  const res = await request(app).post(url).set('Authorization', `Bearer ${fanToken}`).send(body);
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'PREDICTION_UNAVAILABLE');
});

test('an allowing limiter lets the request through to normal handling', async () => {
  const {app, fanToken} = setup({predictionLimiter: async () => ({allowed: true, retryAfter: 0})});
  const res = await request(app).post(url).set('Authorization', `Bearer ${fanToken}`).send(body);
  assert.notEqual(res.status, 429);
  assert.notEqual(res.status, 503);
});

test('without a configured limiter the endpoint behaves as before', async () => {
  const {app, fanToken} = setup({});
  const res = await request(app).post(url).set('Authorization', `Bearer ${fanToken}`).send(body);
  assert.notEqual(res.status, 429);
});
