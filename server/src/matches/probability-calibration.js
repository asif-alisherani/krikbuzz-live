import {estimateWin} from './probability-model.js';
import {evaluateRecordedCycle} from './probability-evaluation.js';

/**
 * Platt scaling for the experimental Monte Carlo win probabilities.
 * The raw model is systematically over- or under-confident; fitting
 * sigmoid(a * logit(p) + b) on recorded checkpoints (predicted probability
 * that the first-batting team wins vs the actual outcome) maps it back onto
 * observed frequencies. Ties are excluded from the binary fit.
 */
const clampP = p => Math.min(0.999, Math.max(0.001, p));
const logit = p => Math.log(clampP(p) / (1 - clampP(p)));
const sigmoid = z => 1 / (1 + Math.exp(-z));

export function applyCalibration(p, {a = 1, b = 0} = {}) {
  if (typeof p !== 'number' || !Number.isFinite(p)) return p;
  return Math.min(0.999, Math.max(0.001, sigmoid(a * logit(p) + b)));
}

/** Fit Platt parameters by Newton iterations on log-loss. Null when unfittable. */
export function fitPlatt(pairs) {
  const xs = [], ys = [];
  for (const pair of pairs || []) {
    const p = pair?.p, y = pair?.y;
    if (typeof p !== 'number' || !Number.isFinite(p)) continue;
    if (y !== 0 && y !== 1) continue;
    xs.push(logit(p));
    ys.push(y);
  }
  if (xs.length < 30) return null;
  if (!ys.includes(0) || !ys.includes(1)) return null;
  let a = 1, b = 0;
  for (let iter = 0; iter < 50; iter++) {
    let gA = 0, gB = 0, hAA = 0, hAB = 0, hBB = 0;
    for (let i = 0; i < xs.length; i++) {
      const q = sigmoid(a * xs[i] + b);
      const w = q * (1 - q);
      const d = q - ys[i];
      gA += d * xs[i];
      gB += d;
      hAA += w * xs[i] * xs[i];
      hAB += w * xs[i];
      hBB += w;
    }
    hAA += 1e-9;
    hBB += 1e-9;
    const det = hAA * hBB - hAB * hAB;
    if (Math.abs(det) < 1e-12) break;
    const dA = (hBB * gA - hAB * gB) / det;
    const dB = (hAA * gB - hAB * gA) / det;
    a -= dA;
    b -= dB;
    if (Math.abs(dA) < 1e-10 && Math.abs(dB) < 1e-10) break;
  }
  a = Math.min(5, Math.max(0.05, a));
  b = Math.min(3, Math.max(-3, b));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return {a, b, sampleSize: xs.length};
}

export function reliabilityBuckets(pairs, bins = 10) {
  const rows = Array.from({length: bins}, (_, i) => ({bin: i, lo: i / bins, hi: (i + 1) / bins, n: 0, predicted: 0, observed: 0}));
  for (const {p, y} of pairs || []) {
    if (typeof p !== 'number' || (y !== 0 && y !== 1)) continue;
    const index = Math.min(bins - 1, Math.max(0, Math.floor(clampP(p) * bins)));
    rows[index].n++;
    rows[index].predicted += p;
    rows[index].observed += y;
  }
  return rows.map(r => ({
    bin: r.bin,
    range: `${Math.round(r.lo * 100)}-${Math.round(r.hi * 100)}%`,
    n: r.n,
    meanPredicted: r.n ? Number((r.predicted / r.n).toFixed(4)) : null,
    observedRate: r.n ? Number((r.observed / r.n).toFixed(4)) : null
  }));
}

/** Weighted mean |predicted - observed| across non-empty reliability bins. */
export function expectedCalibrationError(pairs, bins = 10) {
  const valid = (pairs || []).filter(({p, y}) => typeof p === 'number' && (y === 0 || y === 1));
  if (!valid.length) return null;
  const buckets = reliabilityBuckets(valid, bins);
  let error = 0;
  for (const bucket of buckets) {
    if (!bucket.n) continue;
    error += (bucket.n / valid.length) * Math.abs(bucket.meanPredicted - bucket.observedRate);
  }
  return Number(error.toFixed(4));
}

function roundUnits(first, second, tie) {
  const keys = [first, second, tie];
  const rounded = keys.map(Math.floor);
  let remaining = 1000 - rounded.reduce((a, b) => a + b, 0);
  const order = keys.map((_, i) => i).sort((x, y) => (keys[y] - rounded[y]) - (keys[x] - rounded[x]) || x - y);
  for (let i = 0; i < remaining; i++) rounded[order[i % 3]]++;
  return rounded;
}

/** Apply a fitted calibration to an estimateWin result, preserving the 100.0 total. */
export function applyCalibrationToResult(result, calibration) {
  if (!result || !calibration) return result;
  const denom = result.firstPercent + result.secondPercent;
  if (!(denom > 0)) return result;
  const p = result.firstPercent / denom;
  const q = applyCalibration(p, calibration);
  const tieShare = result.tiePercent / 100;
  const [f, s, t] = roundUnits(q * (1 - tieShare) * 1000, (1 - q) * (1 - tieShare) * 1000, tieShare * 1000);
  return {...result, firstPercent: f / 10, secondPercent: s / 10, tiePercent: t / 10};
}

/**
 * Replay recorded completed cycles through the same strict evaluator the
 * historical replay endpoint uses, and collect (predicted, outcome) pairs
 * for the binary "first-batting team wins" target. Tie matches are skipped.
 */
export async function collectCalibrationPairs(db, {maxCycles = 50, samples = 128, milestones = [3, 6, 9, 12, 15, 18, 21, 24, 27], estimate = null} = {}) {
  const estimateForCalibration = estimate || (input => estimateWin(input, samples));
  const cycles = await db.matchCycle.findMany({
    where: {status: 'COMPLETED'},
    orderBy: {cycle_no: 'desc'},
    take: maxCycles,
    select: {id: true, cycle_no: true, status: true, overs_limit: true, result_type: true, winner_team_id: true}
  });
  const pairs = [];
  for (const cycle of cycles) {
    if (cycle.result_type === 'TIE' || !cycle.winner_team_id) continue;
    const [innings, fixture, lineups] = await Promise.all([
      db.innings.findMany({where: {cycle_id: cycle.id}, orderBy: {innings_no: 'asc'}, select: {id: true, innings_no: true, status: true, batting_team_id: true, bowling_team_id: true, runs: true, wickets: true, legal_balls: true, target: true}}),
      db.matchFixtureDetail.findUnique({where: {cycle_id: cycle.id}, select: {pitch: true}}),
      db.matchLineup.findMany({where: {cycle_id: cycle.id}, select: {team_id: true, bowling_order: true, batting_skill_snapshot: true, bowling_skill_snapshot: true, aggression_snapshot: true, consistency_snapshot: true}})
    ]);
    if (innings.length !== 2) continue;
    const balls = await db.ball.findMany({
      where: {innings_id: {in: innings.map(i => i.id)}},
      orderBy: {seq: 'asc'},
      take: 1001,
      select: {innings_id: true, seq: true, bat_runs: true, extra_runs: true, legal: true, wicket_type: true, score_after: true}
    });
    const evaluation = evaluateRecordedCycle(cycle, innings, balls, fixture, lineups, estimateForCalibration, milestones);
    if (evaluation.reason) continue;
    const y = cycle.winner_team_id === innings[0].batting_team_id ? 1 : 0;
    for (const point of evaluation.points) {
      const denom = point.firstProbability + point.secondProbability;
      if (!(denom > 0)) continue;
      pairs.push({p: point.firstProbability / denom, y});
    }
  }
  return {pairs, cyclesExamined: cycles.length};
}
