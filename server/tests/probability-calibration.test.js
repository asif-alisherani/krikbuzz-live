import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitPlatt, applyCalibration, applyCalibrationToResult, reliabilityBuckets, expectedCalibrationError, collectCalibrationPairs} from '../src/matches/probability-calibration.js';

function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
}
const sigmoid = z => 1 / (1 + Math.exp(-z));
const logit = p => Math.log(p / (1 - p));

test('fitPlatt shrinks an overconfident model and reduces calibration error', () => {
  const random = rng(42);
  const pairs = [];
  for (let i = 0; i < 600; i++) {
    const p = 0.05 + 0.9 * random();
    const trueP = sigmoid(0.45 * logit(p) - 0.2);
    pairs.push({p, y: random() < trueP ? 1 : 0});
  }
  const fit = fitPlatt(pairs);
  assert.ok(fit, 'fit should succeed on 600 pairs');
  assert.ok(fit.a < 0.85, `expected shrinkage a<0.85, got ${fit.a}`);
  assert.equal(fit.sampleSize, 600);
  const before = expectedCalibrationError(pairs);
  const after = expectedCalibrationError(pairs.map(({p, y}) => ({p: applyCalibration(p, fit), y})));
  assert.ok(after < before, `ECE should improve (${before} -> ${after})`);
});

test('fitPlatt rejects insufficient or single-class data', () => {
  assert.equal(fitPlatt([]), null);
  assert.equal(fitPlatt(Array.from({length: 29}, () => ({p: 0.5, y: 1}))), null);
  assert.equal(fitPlatt(Array.from({length: 60}, () => ({p: 0.5, y: 1}))), null);
  assert.equal(fitPlatt(Array.from({length: 60}, (_, i) => ({p: 'bad', y: i % 2}))), null);
});

test('applyCalibration is identity at a=1,b=0 and clamps extremes', () => {
  assert.ok(Math.abs(applyCalibration(0.3, {a: 1, b: 0}) - 0.3) < 1e-9);
  assert.ok(applyCalibration(0, {a: 1, b: 0}) > 0);
  assert.ok(applyCalibration(1, {a: 1, b: 0}) < 1);
  assert.ok(applyCalibration(0.9, {a: 0.5, b: 0}) < 0.9);
  assert.ok(applyCalibration(0.9, {a: 1, b: 0.5}) > 0.9);
});

test('reliability buckets and ECE match hand-computed values', () => {
  const pairs = [
    ...Array.from({length: 8}, () => ({p: 0.05, y: 0})),
    ...Array.from({length: 2}, () => ({p: 0.05, y: 1})),
    ...Array.from({length: 10}, () => ({p: 0.95, y: 1}))
  ];
  const buckets = reliabilityBuckets(pairs);
  const low = buckets[0];
  assert.equal(low.n, 10);
  assert.equal(low.observedRate, 0.2);
  const high = buckets[9];
  assert.equal(high.n, 10);
  assert.equal(high.observedRate, 1);
  assert.equal(expectedCalibrationError(pairs), 0.1);
  assert.equal(expectedCalibrationError([]), null);
});

test('applyCalibrationToResult preserves the 100.0 total and tie share', () => {
  const result = {firstPercent: 80, secondPercent: 15, tiePercent: 5, samples: 512};
  const calibrated = applyCalibrationToResult(result, {a: 0.5, b: 0});
  assert.equal(Math.round((calibrated.firstPercent + calibrated.secondPercent + calibrated.tiePercent) * 10), 1000);
  assert.ok(calibrated.firstPercent < 80);
  assert.equal(calibrated.tiePercent, 5);
  assert.equal(applyCalibrationToResult(result, null), result);
});

function makeCycle(id, {secondInningsRuns}) {
  const teamA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const teamB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const inn1Id = `${id}-inn1`, inn2Id = `${id}-inn2`;
  const balls = [];
  let seq = 0n;
  const pushBall = (inningsId, runs) => {
    seq += 1n;
    balls.push({innings_id: inningsId, seq, bat_runs: runs, extra_runs: 0, legal: true, wicket_type: null, score_after: null});
  };
  for (let i = 0; i < 30; i++) pushBall(inn1Id, 1);
  for (const runs of secondInningsRuns) pushBall(inn2Id, runs);
  const annotate = rows => {
    let r = 0, w = 0, l = 0;
    for (const b of rows) { r += b.bat_runs + b.extra_runs; if (b.wicket_type) w++; if (b.legal) l++; b.score_after = {runs: r, wickets: w, legalBalls: l}; }
    return rows;
  };
  const inn1Balls = annotate(balls.filter(b => b.innings_id === inn1Id));
  const inn2Balls = annotate(balls.filter(b => b.innings_id === inn2Id));
  const inn1Runs = inn1Balls.reduce((n, b) => n + b.bat_runs, 0);
  const inn2Runs = inn2Balls.reduce((n, b) => n + b.bat_runs, 0);
  const firstWins = inn1Runs > inn2Runs;
  return {
    cycle: {id, status: 'COMPLETED', overs_limit: 5, result_type: firstWins ? 'TEAM_A_WIN' : 'TEAM_B_WIN', winner_team_id: firstWins ? teamA : teamB},
    innings: [
      {id: inn1Id, innings_no: 1, status: 'COMPLETED', batting_team_id: teamA, bowling_team_id: teamB, runs: inn1Runs, wickets: 0, legal_balls: 30, target: null},
      {id: inn2Id, innings_no: 2, status: 'COMPLETED', batting_team_id: teamB, bowling_team_id: teamA, runs: inn2Runs, wickets: 0, legal_balls: inn2Balls.length, target: inn1Runs + 1}
    ],
    balls: [...inn1Balls, ...inn2Balls],
    teamA, teamB
  };
}

function calibrationDb(cyclesData) {
  const lineups = [];
  for (const team of ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']) {
    for (let i = 0; i < 11; i++) {
      lineups.push({team_id: team, bowling_order: i < 5 ? i + 1 : null, batting_skill_snapshot: 70, bowling_skill_snapshot: 70, aggression_snapshot: 70, consistency_snapshot: 70});
    }
  }
  const byId = new Map(cyclesData.map(c => [c.cycle.id, c]));
  return {
    matchCycle: {async findMany() { return cyclesData.map(c => c.cycle); }},
    innings: {async findMany({where}) { return byId.get(where.cycle_id)?.innings || []; }},
    ball: {async findMany({where}) { return cyclesData.flatMap(c => c.balls).filter(b => where.innings_id.in.includes(b.innings_id)); }},
    matchFixtureDetail: {async findUnique() { return {pitch: 'BALANCED'}; }},
    matchLineup: {async findMany() { return lineups; }}
  };
}

test('collectCalibrationPairs replays recorded cycles into labelled pairs', async () => {
  const chase = Array(15).fill(2).concat([1]); // 31 runs in 16 balls: chasing team wins
  const defend = Array(29).fill(1).concat([0]); // 29 runs in 30 balls: first team wins
  const cycles = [
    makeCycle('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', {secondInningsRuns: chase}),
    makeCycle('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', {secondInningsRuns: defend}),
    makeCycle('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', {secondInningsRuns: chase})
  ];
  const db = calibrationDb(cycles);
  const stubEstimate = input => input.inningsNo === 1
    ? {firstPercent: 60, secondPercent: 35, tiePercent: 5, samples: 128}
    : {firstPercent: 40, secondPercent: 55, tiePercent: 5, samples: 128};
  const {pairs, cyclesExamined} = await collectCalibrationPairs(db, {estimate: stubEstimate});
  assert.equal(cyclesExamined, 3);
  assert.ok(pairs.length >= 30, `expected >=30 pairs, got ${pairs.length}`);
  assert.ok(pairs.some(p => p.y === 1) && pairs.some(p => p.y === 0));
  assert.ok(pairs.every(p => p.p > 0 && p.p < 1));
  const fit = fitPlatt(pairs);
  assert.ok(fit, 'combined replay pairs should be fittable');
});
