import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseInningsSummaryJson, generateInningsSummary, collectInningsFacts} from '../src/ai/match-summary.js';
import {processInningsSummaryBatch} from '../src/ai/innings-summary-worker.js';

const INNINGS_ID = '77777777-7777-4777-8777-777777777777';

const facts = {
  team: 'Falcons', runs: 82, wickets: 6, legalBalls: 30, overs: '5.0',
  topScorers: [{name: 'Asha', runs: 41, balls: 12}, {name: 'Bala', runs: 20, balls: 9}],
  topBowler: {name: 'Cory', wickets: 3, runsConceded: 25},
  bestOver: {overNo: 4, runs: 18},
  boundaries: {fours: 7, sixes: 2, total: 9}
};

function factsDb() {
  const players = {
    p1: {name: 'Asha'}, p2: {name: 'Bala'}, p3: {name: 'Cory'}
  };
  return {
    innings: {
      async findUnique() {
        return {id: INNINGS_ID, status: 'COMPLETED', runs: 82, wickets: 6, legal_balls: 30, rel_batting_team_id: {id: 't1', name: 'Falcons'}};
      }
    },
    playerInningsStat: {
      async findMany() {
        return [
          {player_id: 'p1', runs: 41, balls_faced: 12, fours: 5, sixes: 1, wickets: 0, runs_conceded: 0},
          {player_id: 'p2', runs: 20, balls_faced: 9, fours: 2, sixes: 1, wickets: 0, runs_conceded: 0},
          {player_id: 'p3', runs: 10, balls_faced: 6, fours: 0, sixes: 0, wickets: 3, runs_conceded: 25}
        ];
      }
    },
    player: {async findUnique({where}) { return players[where.id] || null; }},
    over: {async findFirst() { return {over_no: 4, runs: 18}; }}
  };
}

test('collectInningsFacts aggregates recorded stats', async () => {
  const collected = await collectInningsFacts(factsDb(), INNINGS_ID);
  assert.equal(collected.team, 'Falcons');
  assert.equal(collected.runs, 82);
  assert.equal(collected.topScorers[0].name, 'Asha');
  assert.equal(collected.topBowler.name, 'Cory');
  assert.equal(collected.topBowler.wickets, 3);
  assert.deepEqual(collected.boundaries, {fours: 7, sixes: 2, total: 9});
  assert.equal(collected.bestOver.runs, 18);
});

test('parseInningsSummaryJson accepts exactly three bounded highlights', () => {
  assert.deepEqual(
    parseInningsSummaryJson({headline: 'Falcons post 82', summary: 'Asha starred.', highlights: ['a', 'b', 'c']}),
    {headline: 'Falcons post 82', summary: 'Asha starred.', highlights: ['a', 'b', 'c']}
  );
  assert.equal(parseInningsSummaryJson({headline: 'x', summary: 'y', highlights: ['a', 'b']}), null);
  assert.equal(parseInningsSummaryJson({headline: 'x', summary: 'y', highlights: ['a', 'b', 3]}), null);
  assert.equal(parseInningsSummaryJson({headline: 'x'.repeat(91), summary: 'y', highlights: ['a', 'b', 'c']}), null);
  assert.equal(parseInningsSummaryJson(null), null);
});

test('generateInningsSummary returns validated prose from the provider', async () => {
  const value = await generateInningsSummary(async ({system, text, maxTokens}) => {
    assert.match(system, /ONLY the facts/);
    assert.equal(JSON.parse(text).team, 'Falcons');
    assert.equal(maxTokens, 220);
    return {headline: 'Falcons post 82', summary: 'Asha top-scored.', highlights: ['h1', 'h2', 'h3']};
  }, facts);
  assert.equal(value.highlights.length, 3);
  await assert.rejects(
    generateInningsSummary(async () => ({headline: 'x', summary: 'y', highlights: ['only', 'two']}), facts),
    /Invalid innings summary/
  );
});

function workerDb() {
  const upserts = [];
  let claimCalls = 0;
  const job = {id: 'job-1', claim_token: 'tok-1', match_id: 'demo', ball_seq: 31, payload: {inningsId: INNINGS_ID}, attempts: 1};
  const tx = {
    async $queryRaw() { return [{id: 'job-1'}]; },
    inningsSummary: {async upsert(args) { upserts.push(args); return args; }},
    outboxEvent: {async update() {}}
  };
  const db = {
    ...factsDb(),
    async $queryRaw(strings) {
      const sql = strings.join(' ');
      if (sql.includes('UPDATE outbox_events o SET claim_token')) {
        claimCalls++;
        return claimCalls === 1 ? [job] : [];
      }
      return [];
    },
    async $transaction(fn) { return fn(tx); },
    outboxEvent: {async updateMany() { return {count: 1}; }, async update() {}}
  };
  return {db, upserts};
}

test('worker stores AI innings summary when the provider responds', async () => {
  const {db, upserts} = workerDb();
  const processed = await processInningsSummaryBatch(db, async () => ({
    headline: 'Falcons post 82', summary: 'Asha led the way.', highlights: ['h1', 'h2', 'h3']
  }));
  assert.equal(processed, 1);
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].create.source, 'AI');
  assert.equal(upserts[0].create.status, 'READY');
  assert.equal(upserts[0].create.highlights.length, 3);
});

test('worker falls back to deterministic highlights when the provider fails', async () => {
  const {db, upserts} = workerDb();
  const processed = await processInningsSummaryBatch(db, async () => { throw Error('provider down'); });
  assert.equal(processed, 1);
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].create.source, 'FALLBACK');
  assert.equal(upserts[0].create.highlights.length, 3);
  assert.match(upserts[0].create.summary_text, /Falcons scored 82\/6/);
});
