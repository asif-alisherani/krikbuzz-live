/**
 * G2 innings summary: built only from recorded ball/over facts passed in by
 * the caller. This module never invents a number — every value in the text
 * comes from the `facts` argument, and incomplete facts yield null.
 */
const safeInt = value => Number.isSafeInteger(value) && value >= 0;

export function oversText(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

/**
 * facts: {
 *   teamName, runs, wickets, legalBalls,
 *   topScorer: { name, runs, balls } | null,
 *   bestOver: { overNo, runs } | null,
 *   topBowler: { name, wickets } | null,
 *   boundaries: { fours, sixes, total } | null
 * }
 * Returns { overs, summary, highlights[3] } or null when facts are incomplete.
 */
export function buildInningsSummary(facts) {
  if (!facts || typeof facts.teamName !== 'string' || !facts.teamName) return null;
  if (![facts.runs, facts.wickets, facts.legalBalls].every(safeInt)) return null;
  if (facts.wickets > 10 || facts.legalBalls <= 0) return null;

  const overs = oversText(facts.legalBalls);
  const summary = `${facts.teamName} scored ${facts.runs}/${facts.wickets} in ${overs} overs.`;

  const highlights = [];

  // Highlight 1: top scorer (from recorded batting aggregation).
  if (facts.topScorer && typeof facts.topScorer.name === 'string'
      && safeInt(facts.topScorer.runs) && safeInt(facts.topScorer.balls)) {
    highlights.push(`${facts.topScorer.name} top-scored with ${facts.topScorer.runs} off ${facts.topScorer.balls} balls.`);
  } else {
    highlights.push('No batting deliveries were recorded in this innings.');
  }

  // Highlight 2: biggest completed over, else boundary count.
  if (facts.bestOver && safeInt(facts.bestOver.overNo) && facts.bestOver.overNo >= 1 && safeInt(facts.bestOver.runs)) {
    highlights.push(`Over ${facts.bestOver.overNo} was the biggest over with ${facts.bestOver.runs} runs.`);
  } else if (facts.boundaries && safeInt(facts.boundaries.total)) {
    highlights.push(`${facts.boundaries.total} boundaries were recorded in this innings.`);
  } else {
    highlights.push('No completed over was recorded in this innings.');
  }

  // Highlight 3: leading bowler, else boundary split.
  if (facts.topBowler && typeof facts.topBowler.name === 'string'
      && safeInt(facts.topBowler.wickets) && facts.topBowler.wickets > 0) {
    highlights.push(`${facts.topBowler.name} led the bowling with ${facts.topBowler.wickets} wicket${facts.topBowler.wickets === 1 ? '' : 's'}.`);
  } else if (facts.boundaries && safeInt(facts.boundaries.fours) && safeInt(facts.boundaries.sixes)) {
    highlights.push(`${facts.boundaries.fours} fours and ${facts.boundaries.sixes} sixes were hit.`);
  } else {
    highlights.push(`${facts.wickets} wickets fell in this innings.`);
  }

  return { overs, summary, highlights };
}
