import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulatorTick} from '../src/simulator/engine.js';

test('simulator transaction timeout is bounded and passed to Prisma', async () => {
  let calls = 0;
  const db = {$transaction: async (_callback, options) => {
    calls++;
    assert.equal(options.timeout, 30000);
    return {status:'not_due'};
  }};
  for (const value of [0, 999, 60001, NaN, 1.5]) {
    await assert.rejects(simulatorTick(db, {transactionTimeoutMs:value}), /Invalid simulator transaction timeout/);
  }
  assert.equal(calls,0);
  assert.deepEqual(await simulatorTick(db,{transactionTimeoutMs:30000}),{status:'not_due'});
  assert.equal(calls,1);
});
