import assert from 'node:assert/strict';
import test from 'node:test';
import {buildInningsSummary, oversText} from '../src/matches/innings-summary.js';

const base = {
  teamName: 'Team A', runs: 84, wickets: 6, legalBalls: 30,
  topScorer: {name: 'Opener One', runs: 41, balls: 18},
  bestOver: {overNo: 4, runs: 17},
  topBowler: {name: 'Quick Bowler', wickets: 3},
  boundaries: {fours: 8, sixes: 2, total: 10}
};

test('oversText formats legal balls as cricket overs', () => {
  assert.equal(oversText(0), '0.0');
  assert.equal(oversText(6), '1.0');
  assert.equal(oversText(30), '5.0');
  assert.equal(oversText(11), '1.5');
});

test('builds a summary with exactly three grounded highlights', () => {
  const built = buildInningsSummary(base);
  assert.equal(built.overs, '5.0');
  assert.equal(built.summary, 'Team A scored 84/6 in 5.0 overs.');
  assert.equal(built.highlights.length, 3);
  assert.match(built.highlights[0], /Opener One top-scored with 41 off 18 balls/);
  assert.match(built.highlights[1], /Over 4 was the biggest over with 17 runs/);
  assert.match(built.highlights[2], /Quick Bowler led the bowling with 3 wickets/);
});

test('falls back to boundaries when no bowler took a wicket', () => {
  const built = buildInningsSummary({...base, topBowler: null});
  assert.match(built.highlights[2], /8 fours and 2 sixes were hit/);
});

test('uses singular wicket for a one-wicket haul', () => {
  const built = buildInningsSummary({...base, topBowler: {name: 'Solo', wickets: 1}});
  assert.match(built.highlights[2], /Solo led the bowling with 1 wicket\./);
});

test('returns null for incomplete or unsafe facts', () => {
  assert.equal(buildInningsSummary(null), null);
  assert.equal(buildInningsSummary({...base, teamName: ''}), null);
  assert.equal(buildInningsSummary({...base, runs: -1}), null);
  assert.equal(buildInningsSummary({...base, wickets: 11}), null);
  assert.equal(buildInningsSummary({...base, legalBalls: 0}), null);
  assert.equal(buildInningsSummary({...base, runs: 1.5}), null);
});
