import {ProviderBudgetError} from './provider-budget.js';
import {logAiFailure} from './provider.js';
import {aiServiceEnabled,lockAiServiceEnabled} from './service-gate.js';

/** Claim only commentary jobs, invoke AI outside transactions, finalize iff lease is still ours. */
export async function processCommentaryBatch(db, generate, {maxAttempts = 8, leaseSeconds = 30, matchId = null, policyMode = 'competition', concurrency = 1, onDeferred = () => {}, generateBatch = null, batchWaitMs = 0} = {}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100) throw Error('Invalid commentary attempt limit');
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) throw Error('Invalid commentary concurrency');
  if (generateBatch !== null && typeof generateBatch !== 'function') throw Error('Invalid batch generator');
  if (!Number.isInteger(batchWaitMs) || batchWaitMs < 0 || batchWaitMs > 18000) throw Error('Invalid commentary batch wait');
  if (!await aiServiceEnabled(db, 'commentary', policyMode)) return 0;
  const rows = await db.$queryRaw`WITH candidate AS (SELECT id,available_at FROM outbox_events WHERE event_type='COMMENTARY_REQUESTED' AND (${matchId}::text IS NULL OR match_id=${matchId}) AND dispatched_at IS NULL AND available_at<=clock_timestamp() AND (claimed_until IS NULL OR claimed_until<=clock_timestamp()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT ${concurrency}) UPDATE outbox_events o SET claim_token=gen_random_uuid(),claimed_until=clock_timestamp()+make_interval(secs=>${leaseSeconds}::double precision),attempts=attempts+1 FROM candidate c WHERE o.id=c.id AND (${batchWaitMs}::integer=0 OR (SELECT count(*) FROM candidate)>=${concurrency} OR EXISTS (SELECT 1 FROM candidate WHERE available_at<=clock_timestamp()-make_interval(secs=>${batchWaitMs}::double precision/1000))) RETURNING o.id,o.claim_token,o.match_id,o.ball_seq,o.payload,o.attempts`;
  if (!rows.length) return 0;
  if (!await aiServiceEnabled(db, 'commentary', policyMode)) {
    for (const job of rows) await db.outboxEvent.updateMany({where: {id: job.id, claim_token: job.claim_token, dispatched_at: null}, data: {claimed_until: null, claim_token: null}});
    return 0;
  }
  if (!generateBatch) {
    await Promise.allSettled(rows.map(job => processClaimedCommentaryJob(db, generate, job, {maxAttempts, policyMode, onDeferred})));
  } else {
    // Load each committed delivery once. Invalid jobs fail independently, and the
    // same budget/rate-limit error is propagated to each lease if the shared call fails.
    const loaded = await Promise.allSettled(rows.map(job=>db.ball.findUnique({where:{id:job.payload?.ballId}})));
    const valid = [], lines = new Map();
    for (let i=0;i<rows.length;i++) {
      const entry=loaded[i], ball=entry.status==='fulfilled'?entry.value:null;
      if(ball&&ball.match_id===rows[i].match_id&&ball.seq===rows[i].ball_seq)valid.push({job:rows[i],ball});
    }
    let batchError;
    if(valid.length) {
      try {
        // Resolve participant names with one bounded lookup, not a query per ball.
        // A missing/unavailable name never prevents the factual AI line.
        const ids=[...new Set(valid.flatMap(({ball})=>[ball.batter_id,ball.bowler_id]).filter(Boolean))];
        let names=new Map();
        if(ids.length&&db.player?.findMany)try{const players=await db.player.findMany({where:{id:{in:ids}},select:{id:true,name:true}});names=new Map(players.map(p=>[p.id,p.name]))}catch{/* optional enrichment */}
        const output=await generateBatch(valid.map(({ball})=>({...ball,commentaryParticipants:{batter:names.get(ball.batter_id),bowler:names.get(ball.bowler_id)}})));
        if(!Array.isArray(output)||output.length!==valid.length||output.some(line=>line!==null&&(typeof line!=='string'||!line.trim())))throw Error('Invalid commentary batch output');
        valid.forEach((x,i)=>lines.set(x.job.id,output[i]));
      } catch(error){batchError=error}
    }
    // Bound simultaneous finalization transactions to the small external DB pool.
    for(let i=0;i<rows.length;i+=2) await Promise.allSettled(rows.slice(i,i+2).map((job,offset)=>{
      const entry=loaded[i+offset], ball=entry.status==='fulfilled'?entry.value:null;
      return processClaimedCommentaryJob(db,async()=>{
        if(batchError)throw batchError;
        if(!lines.has(job.id))throw Error('Invalid commentary job');
        if(lines.get(job.id)===null)throw Error('Unverified commentary batch item');
        return lines.get(job.id);
      },job,{maxAttempts,policyMode,onDeferred,loadedBall:ball});
    }));
  }
  return rows.length;
}

/** Process one leased commentary job. Exported for focused tests. */
export async function processClaimedCommentaryJob(db, generate, job, {maxAttempts = 8, policyMode = 'competition', onDeferred = () => {}, loadedBall = undefined} = {}) {
  try {
    const ball = loadedBall===undefined?await db.ball.findUnique({where: {id: job.payload?.ballId}}):loadedBall;
    if (!ball || ball.match_id !== job.match_id || ball.seq !== job.ball_seq) throw Error('Invalid commentary job');
    const text = await generate(ball);
    if (typeof text !== 'string' || !text.trim()) throw Error('Invalid commentary');
    await db.$transaction(async tx => {
      const enabled = await lockAiServiceEnabled(tx, 'commentary', policyMode);
      const claimed = await tx.$queryRaw`SELECT id FROM outbox_events WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid AND dispatched_at IS NULL FOR UPDATE`;
      if (!claimed.length) return;
      if (!enabled) { await tx.outboxEvent.update({where: {id: job.id}, data: {claimed_until: null, claim_token: null}}); return; }
      await tx.commentary.update({where: {ball_id: ball.id}, data: {text, source: 'AI', status: 'READY', ai_job_status: 'SUCCEEDED', attempts: job.attempts, updated_at: new Date()}});
      await tx.outboxEvent.create({data: {match_id: ball.match_id, event_type: 'COMMENTARY_READY', ball_seq: ball.seq, payload: {seq: Number(ball.seq), text, source: 'AI'}, idempotency_key: `commentary-ready:${ball.id}`}});
      await tx.outboxEvent.update({where: {id: job.id}, data: {dispatched_at: new Date(), claimed_until: null, claim_token: null, last_error_code: null}});
    });
  } catch (error) {
    const deferred = error instanceof ProviderBudgetError;
    const delay = Math.max(1000, Math.min(86400000, Number(error.retryAfterMs) || Math.min(60000, 1000 * 2 ** Math.min(job.attempts, 6))));
    if (deferred || error.retryAfterMs > 0) onDeferred(delay);
    logAiFailure('commentary-worker',error);
    await db.$transaction(async tx => {
      const claimed = await tx.$queryRaw`SELECT id FROM outbox_events WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid AND dispatched_at IS NULL FOR UPDATE`;
      if (!claimed.length) return;
      const exhausted = !deferred && job.attempts >= maxAttempts;
      if (job.payload?.ballId) await tx.commentary.updateMany({where: {ball_id: job.payload.ballId}, data: {ai_job_status: exhausted ? 'FAILED' : 'PENDING', attempts: deferred ? Math.max(0, job.attempts - 1) : job.attempts, updated_at: new Date()}});
      await tx.outboxEvent.update({where: {id: job.id}, data: {claimed_until: null, claim_token: null, last_error_code: deferred ? error.code : 'AI_GENERATION_FAILED', ...(deferred ? {attempts: {decrement: 1}} : {}), ...(exhausted ? {dispatched_at: new Date()} : {available_at: new Date(Date.now() + delay)})}});
    });
  }
}
