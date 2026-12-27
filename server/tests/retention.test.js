import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runRetentionCleanup} from '../src/retention/cleanup.js';

function fakeDb({failModel = null} = {}) {
  const calls = [];
  const model = name => ({
    async deleteMany({where}) {
      calls.push({name, where});
      if (failModel === name) throw Error('delete failed');
      return {count: 3};
    },
    async count({where}) {
      calls.push({name, where, countOnly: true});
      return 7;
    }
  });
  const db = {
    outboxEvent: model('outboxEvent'),
    aIUsageLog: model('aIUsageLog'),
    loginAttempt: model('loginAttempt'),
    passwordResetToken: model('passwordResetToken'),
    userSessionRevocation: model('userSessionRevocation'),
    userNotification: model('userNotification'),
    async $executeRaw() { calls.push({name: 'raw-delete'}); return 5; },
    async $queryRaw() { return [{n: 9}]; }
  };
  return {db, calls};
}

test('retention deletes from every operational table and reports counts', async () => {
  const {db, calls} = fakeDb();
  const results = await runRetentionCleanup(db, {now: new Date('2026-08-01T00:00:00Z')});
  assert.equal(results.outbox_events, 3);
  assert.equal(results.ai_usage_logs, 3);
  assert.equal(results.login_attempts, 3);
  assert.equal(results.password_reset_tokens, 3);
  assert.equal(results.user_session_revocations, 3);
  assert.equal(results.user_notifications, 3);
  // push_deliveries has no Prisma model: raw SQL sweep.
  assert.equal(results.push_deliveries, 5);
  assert.ok(calls.some(c => c.name === 'raw-delete'));
  const outbox = calls.find(c => c.name === 'outboxEvent');
  assert.ok(outbox.where.dispatched_at.lt instanceof Date);
});

test('retention dry-run counts without deleting', async () => {
  const {db, calls} = fakeDb();
  const results = await runRetentionCleanup(db, {dryRun: true});
  assert.equal(results.outbox_events, 7);
  assert.equal(results.push_deliveries, 9);
  assert.ok(!calls.some(c => c.name === 'raw-delete'));
  assert.ok(calls.every(c => c.countOnly || c.name === undefined || c.name === 'raw-delete' ? true : c.countOnly));
});

test('a failing sweep is logged and does not block the rest', async () => {
  const {db} = fakeDb({failModel: 'loginAttempt'});
  const warned = [];
  const logger = {warn: msg => warned.push(msg)};
  const results = await runRetentionCleanup(db, {logger});
  assert.equal(results.login_attempts, null);
  assert.equal(results.outbox_events, 3);
  assert.ok(warned.some(m => m.includes('login_attempts')));
});
