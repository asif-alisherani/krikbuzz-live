import {ProviderBudgetError} from './provider-budget.js';
import {aiServiceEnabled,lockAiServiceEnabled} from './service-gate.js';
import {generateInningsSummary,collectInningsFacts} from './match-summary.js';
import {buildInningsSummary} from '../matches/innings-summary.js';

/**
 * G2 innings summaries: the provider receives only DB-computed facts and
 * returns prose constrained to them. Any non-budget provider failure falls
 * back to the deterministic recorded-balls summary (source FALLBACK) so the
 * endpoint always has content; budget deferrals retry later instead.
 */
export async function processInningsSummaryBatch(db, generateJson, {maxAttempts = 4, leaseSeconds = 60, policyMode = 'competition', onDeferred = () => {}} = {}) {
  if (!await aiServiceEnabled(db, 'summary', policyMode)) return 0;
  const rows = await db.$queryRaw`WITH candidate AS (SELECT id FROM outbox_events WHERE event_type='INNINGS_SUMMARY_REQUESTED' AND dispatched_at IS NULL AND available_at<=clock_timestamp() AND (claimed_until IS NULL OR claimed_until<=clock_timestamp()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE outbox_events o SET claim_token=gen_random_uuid(),claimed_until=clock_timestamp()+make_interval(secs=>${leaseSeconds}::double precision),attempts=attempts+1 FROM candidate c WHERE o.id=c.id RETURNING o.id,o.claim_token,o.match_id,o.ball_seq,o.payload,o.attempts`;
  if (!rows.length) return 0;
  const job = rows[0];
  try {
    if (!await aiServiceEnabled(db, 'summary', policyMode)) {
      await db.outboxEvent.updateMany({where: {id: job.id, claim_token: job.claim_token, dispatched_at: null}, data: {claimed_until: null, claim_token: null}});
      return 0;
    }
    const inningsId = job.payload?.inningsId;
    if (typeof inningsId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inningsId)) throw Error('Invalid innings summary job');
    const facts = await collectInningsFacts(db, inningsId);
    if (!facts) throw Error('Innings facts unavailable');
    let stored;
    try {
      const ai = await generateInningsSummary(generateJson, facts);
      stored = {headline: ai.headline, summary: ai.summary, highlights: ai.highlights, source: 'AI'};
    } catch (error) {
      if (error instanceof ProviderBudgetError) throw error;
      const det = buildInningsSummary({
        teamName: facts.team, runs: facts.runs, wickets: facts.wickets, legalBalls: facts.legalBalls,
        topScorer: facts.topScorers[0] ?? null, bestOver: facts.bestOver,
        topBowler: facts.topBowler ? {name: facts.topBowler.name, wickets: facts.topBowler.wickets} : null,
        boundaries: facts.boundaries
      });
      if (!det) throw error;
      stored = {headline: `${facts.team} ${facts.runs}/${facts.wickets} (${facts.overs} overs)`, summary: det.summary, highlights: det.highlights, source: 'FALLBACK'};
    }
    await db.$transaction(async tx => {
      const enabled = await lockAiServiceEnabled(tx, 'summary', policyMode);
      const claimed = await tx.$queryRaw`SELECT id FROM outbox_events WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid AND dispatched_at IS NULL FOR UPDATE`;
      if (!claimed.length) return;
      if (!enabled) { await tx.outboxEvent.update({where: {id: job.id}, data: {claimed_until: null, claim_token: null}}); return; }
      await tx.inningsSummary.upsert({
        where: {innings_id: inningsId},
        create: {innings_id: inningsId, headline: stored.headline, summary_text: stored.summary, highlights: stored.highlights, source: stored.source, status: 'READY', generated_at: new Date()},
        update: {headline: stored.headline, summary_text: stored.summary, highlights: stored.highlights, source: stored.source, status: 'READY', generated_at: new Date()}
      });
      await tx.outboxEvent.update({where: {id: job.id}, data: {dispatched_at: new Date(), claimed_until: null, claim_token: null, last_error_code: null}});
    });
  } catch (error) {
    const deferred = error instanceof ProviderBudgetError;
    const delay = Math.max(1000, Math.min(86400000, Number(error.retryAfterMs) || Math.min(60000, 1000 * 2 ** Math.min(job.attempts, 6))));
    if (deferred || error.retryAfterMs > 0) onDeferred(delay);
    if (!deferred) console.error('Innings summary generation failed:', error.message);
    await db.$transaction(async tx => {
      const claimed = await tx.$queryRaw`SELECT id FROM outbox_events WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid AND dispatched_at IS NULL FOR UPDATE`;
      if (!claimed.length) return;
      const exhausted = !deferred && job.attempts >= maxAttempts;
      await tx.outboxEvent.update({where: {id: job.id}, data: {claimed_until: null, claim_token: null, last_error_code: deferred ? error.code : 'INNINGS_SUMMARY_FAILED', ...(deferred ? {attempts: {decrement: 1}} : {}), ...(exhausted ? {dispatched_at: new Date()} : {available_at: new Date(Date.now() + delay)})}});
    });
  }
  return 1;
}
