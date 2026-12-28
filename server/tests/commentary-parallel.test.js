import {test} from 'node:test';
import assert from 'node:assert/strict';
import {processCommentaryBatch} from '../src/ai/commentary-worker.js';

function fakeDb() {
  const jobs = [
    {id: 'job-1', claim_token: 'tok-1', match_id: 'demo', ball_seq: 1, payload: {ballId: 'ball-1'}, attempts: 1},
    {id: 'job-2', claim_token: 'tok-2', match_id: 'demo', ball_seq: 2, payload: {ballId: 'ball-2'}, attempts: 1}
  ];
  const balls = {
    'ball-1': {id: 'ball-1', match_id: 'demo', seq: 1},
    'ball-2': {id: 'ball-2', match_id: 'demo', seq: 2}
  };
  const updated = [];
  const createdEvents = [];
  const failed = [];
  let claimCalls = 0;
  const tx = {
    async $queryRaw() { return [{id: 'leased'}]; },
    commentary: {async update({where, data}) { updated.push({ball_id: where.ball_id, ...data}); },async updateMany({where,data}){failed.push({ball_id:where.ball_id,...data});return {count:1};}},
    outboxEvent: {
      async create({data}) { createdEvents.push(data); },
      async update() {}
    }
  };
  const db = {
    async $queryRaw(strings, ...values) {
      const sql = strings.join(' ');
      if (sql.includes('UPDATE outbox_events o SET claim_token')) {
        claimCalls++;
        const limit = values.includes(2) ? 2 : 1;
        return claimCalls === 1 ? jobs.slice(0, Number.isInteger(limit) ? limit : 1) : [];
      }
      return [];
    },
    async $transaction(fn) { return fn(tx); },
    ball: {async findUnique({where}) { return balls[where.id] || null; }},
    outboxEvent: {async updateMany() { return {count: 1}; }}
  };
  return {db, updated, createdEvents, failed};
}

test('commentary batch processes claimed jobs concurrently', async () => {
  const {db, updated, createdEvents} = fakeDb();
  let active = 0, maxActive = 0;
  const generate = async ball => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(r => setTimeout(r, 40));
    active--;
    return `Boundary! ${ball.id}`;
  };
  const count = await processCommentaryBatch(db, generate, {concurrency: 2});
  assert.equal(count, 2);
  assert.equal(maxActive, 2);
  assert.equal(updated.length, 2);
  assert.ok(updated.every(u => u.source === 'AI' && u.status === 'READY'));
  assert.equal(createdEvents.length, 2);
  assert.ok(createdEvents.every(e => e.event_type === 'COMMENTARY_READY'));
});

test('commentary batch with concurrency 1 keeps sequential semantics', async () => {
  const {db, updated} = fakeDb();
  const generate = async ball => `Shot ${ball.id}`;
  const count = await processCommentaryBatch(db, generate, {});
  assert.equal(count, 1);
  assert.equal(updated.length, 1);
});

test('batched worker finalizes each claimed ball with one provider request', async () => {
  const {db,updated,createdEvents}=fakeDb();
  let calls=0;
  const count=await processCommentaryBatch(db,()=>{throw Error('single generation must not run')},{
    concurrency:2,batchWaitMs:12500,generateBatch:async balls=>{calls++;return balls.map(ball=>'AI '+ball.id)}
  });
  assert.equal(count,2);assert.equal(calls,1);
  assert.deepEqual(updated.map(u=>u.text).sort(),['AI ball-1','AI ball-2']);
  assert.equal(createdEvents.length,2);
});

test('valid compact batch lines are published even when another item requires retry',async()=>{
 const {db,updated,createdEvents,failed}=fakeDb();
 await processCommentaryBatch(db,()=>{throw Error('single generation must not run')},{concurrency:2,generateBatch:async()=>['Verified ball one',null]});
 assert.equal(updated.length,1);
 assert.equal(updated[0].ball_id,'ball-1');
 assert.equal(createdEvents.length,1);
 assert.equal(failed.length,1);
 assert.equal(failed[0].ball_id,'ball-2');
 assert.equal(failed[0].ai_job_status,'PENDING');
});

test('participant names are loaded once per commentary batch',async()=>{const {db,updated}=fakeDb();const orig=db.ball.findUnique;db.ball.findUnique=async args=>({...await orig(args),batter_id:'batter',bowler_id:'bowler'});let lookups=0;db.player={findMany:async()=>{lookups++;return [{id:'batter',name:'Batter'},{id:'bowler',name:'Bowler'}]}};await processCommentaryBatch(db,()=>{throw Error('not used')},{concurrency:2,generateBatch:async balls=>balls.map(ball=>ball.commentaryParticipants.bowler+' to '+ball.commentaryParticipants.batter)});assert.equal(lookups,1);assert.equal(updated.length,2);assert.ok(updated.every(u=>u.text==='Bowler to Batter'))});
