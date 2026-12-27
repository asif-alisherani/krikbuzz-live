import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';
import {resolveFixtureMode, setFixtureMode} from '../src/fixtures/fixture-mode.js';

test('resolveFixtureMode precedence: admin setting > env > prior cycle > standard', async () => {
  const withSetting = {fixtureModeSetting: {async findUnique() { return {fictional_enabled: false, updated_at: new Date(), updated_by: 'admin-1'}; }}};
  const mode = await resolveFixtureMode(withSetting, {envFictional: true, priorFictional: true});
  assert.equal(mode.fictional, false);
  assert.equal(mode.source, 'admin-setting');

  const noSetting = {fixtureModeSetting: {async findUnique() { return null; }}};
  assert.equal((await resolveFixtureMode(noSetting, {envFictional: true, priorFictional: false})).source, 'env');
  assert.equal((await resolveFixtureMode(noSetting, {envFictional: false, priorFictional: true})).source, 'prior-fictional-cycle');
  const standard = await resolveFixtureMode(noSetting, {});
  assert.equal(standard.fictional, false);
  assert.equal(standard.source, 'standard');

  const noModel = {};
  assert.equal((await resolveFixtureMode(noModel, {priorFictional: true})).fictional, true);
});

test('setFixtureMode upserts the singleton row', async () => {
  let saved = null;
  const db = {fixtureModeSetting: {async upsert(args) { saved = args; return {fictional_enabled: args.update.fictional_enabled, updated_at: new Date()}; }}};
  await setFixtureMode(db, false, 'admin-9');
  assert.equal(saved.where.id, 1);
  assert.equal(saved.create.fictional_enabled, false);
  assert.equal(saved.update.updated_by, 'admin-9');
});

const secret = 'fixture-mode-test-secret-0123456789ab';

function setup({priorFictional = true} = {}) {
  const users = [
    {id: '11111111-1111-4111-8111-111111111111', display_name: 'Admin', role: 'ADMIN', is_active: true},
    {id: '22222222-2222-4222-8222-222222222222', display_name: 'Fan', role: 'FAN', is_active: true}
  ];
  let setting = null;
  const db = {
    $queryRaw: async () => [{ok: 1}],
    user: {async findUnique({where}) { return users.find(u => u.id === where.id) || null; }},
    match: {async findMany() { return []; }, async findUnique() { return null; }},
    matchCycle: {async findFirst() { return {id: 'cycle-1'}; }, async findMany() { return []; }},
    matchFixtureDetail: {async findUnique() { return priorFictional ? {cycle_id: 'cycle-1'} : null; }},
    fixtureModeSetting: {
      async findUnique() { return setting; },
      async upsert({create, update}) { setting = {...create, ...update, updated_at: new Date()}; return setting; }
    }
  };
  const redis = {isReady: true, async ping() { return 'PONG'; }};
  const app = createApp({db, redis, jwtSecret: secret, authLimiter: async () => ({allowed: true, retryAfter: 0})});
  const tokenFor = user => jwt.sign({role: user.role}, secret, {algorithm: 'HS256', subject: user.id, issuer: 'krikbuzz-live', audience: 'krikbuzz-client', expiresIn: '2h', jwtid: `jti-${user.id}`});
  return {app, adminToken: tokenFor(users[0]), fanToken: tokenFor(users[1]), getSetting: () => setting};
}

test('admin fixture mode: latch first, then switch-back overrides history', async () => {
  const savedEnv = process.env.FICTIONAL_FIXTURES_ENABLED;
  delete process.env.FICTIONAL_FIXTURES_ENABLED;
  try {
    const {app, adminToken, fanToken, getSetting} = setup({priorFictional: true});

    const initial = await request(app).get('/api/admin/fixtures/mode').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(initial.status, 200);
    assert.equal(initial.body.mode, 'FICTIONAL');
    assert.equal(initial.body.source, 'prior-fictional-cycle');

    const forbidden = await request(app).get('/api/admin/fixtures/mode').set('Authorization', `Bearer ${fanToken}`);
    assert.equal(forbidden.status, 403);

    const switched = await request(app).post('/api/admin/fixtures/mode').set('Authorization', `Bearer ${adminToken}`)
      .send({fictionalEnabled: false, reason: 'Switching back to standard fixtures'});
    assert.equal(switched.status, 200);
    assert.equal(switched.body.mode, 'STANDARD');
    assert.equal(getSetting().fictional_enabled, false);
    assert.equal(getSetting().updated_by, '11111111-1111-4111-8111-111111111111');

    const after = await request(app).get('/api/admin/fixtures/mode').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(after.body.mode, 'STANDARD');
    assert.equal(after.body.source, 'admin-setting');

    const invalid = await request(app).post('/api/admin/fixtures/mode').set('Authorization', `Bearer ${adminToken}`)
      .send({fictionalEnabled: 'yes', reason: 'bad'});
    assert.equal(invalid.status, 400);
  } finally {
    if (savedEnv === undefined) delete process.env.FICTIONAL_FIXTURES_ENABLED;
    else process.env.FICTIONAL_FIXTURES_ENABLED = savedEnv;
  }
});
