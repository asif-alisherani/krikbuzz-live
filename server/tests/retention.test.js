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
    chatMessage: model('chatMessage'),
    matchReaction: model('matchReaction'),
    matchPollVote: model('matchPollVote'),
    customMatchPollVote: model('customMatchPollVote'),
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
  assert.equal(results.chat_messages, 3);
  assert.equal(results.match_reactions, 3);
  assert.equal(results.match_poll_votes, 3);
  assert.equal(results.custom_match_poll_votes, 3);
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

test('retention periods are configurable and 0 disables a sweep', async () => {
  const {db, calls} = fakeDb();
  const now = new Date('2026-08-01T00:00:00Z');
  const results = await runRetentionCleanup(db, {now, retentionDays: {chatMessages: 10, matchReactions: 0, matchPollVotes: 30, customMatchPollVotes: 30}});
  assert.equal(results.match_reactions, 'disabled');
  assert.ok(!calls.some(c => c.name === 'matchReaction'), 'disabled sweep must not delete');
  const chat = calls.find(c => c.name === 'chatMessage');
  assert.equal(chat.where.created_at.lt.toISOString(), '2026-07-22T00:00:00.000Z');
  const poll = calls.find(c => c.name === 'matchPollVote');
  assert.equal(poll.where.created_at.lt.toISOString(), '2026-07-02T00:00:00.000Z');
  const custom = calls.find(c => c.name === 'customMatchPollVote');
  assert.equal(custom.where.created_at.lt.toISOString(), '2026-07-02T00:00:00.000Z');
  // Defaults still apply where not overridden.
  const outbox = calls.find(c => c.name === 'outboxEvent');
  assert.equal(outbox.where.dispatched_at.lt.toISOString(), '2026-07-02T00:00:00.000Z');
});
