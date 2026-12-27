const STYLES=['SCORES_FIRST','RESULT_FIRST'];
/** The provider selects a presentation only. It never writes or changes the score or result. */
export function createMatchSummaryGenerator(generateJson){return async facts=>{
 const value=await generateJson({system:'Choose a brief neutral ordering for a simulated cricket match summary. Do not generate prose or invent any facts. Return only the requested style.',text:JSON.stringify({firstRuns:facts.firstRuns,firstWickets:facts.firstWickets,secondRuns:facts.secondRuns,secondWickets:facts.secondWickets,result:facts.result}),schema:{type:'OBJECT',properties:{style:{type:'STRING',enum:STYLES}},required:['style']},maxTokens:32});
 if(!value||Object.keys(value).length!==1||!STYLES.includes(value.style))throw Error('Invalid summary style');return value.style;
}}
export function summaryText(card,style='SCORES_FIRST',language='en'){
 if(card?.cycle?.status!=='COMPLETED'||card.innings?.length!==2)return null;
 const [a,b]=card.innings;if(!a?.battingTeam?.name||!b?.battingTeam?.name||![a.runs,a.wickets,a.legalBalls,b.runs,b.wickets,b.legalBalls].every(Number.isSafeInteger))return null;
 const overs=n=>`${Math.floor(n/6)}.${n%6}`;
 const scores=language==='hi'?`${a.battingTeam.name} ने ${overs(a.legalBalls)} ओवर में ${a.runs}/${a.wickets} बनाए; जवाब में ${b.battingTeam.name} ने ${overs(b.legalBalls)} ओवर में ${b.runs}/${b.wickets} बनाए।`:`${a.battingTeam.name} scored ${a.runs}/${a.wickets} in ${overs(a.legalBalls)} overs; ${b.battingTeam.name} replied with ${b.runs}/${b.wickets} in ${overs(b.legalBalls)} overs.`;
 const winner=[a,b].find(i=>i.battingTeam.id===card.cycle.winnerTeamId)?.battingTeam.name;
 const result=card.cycle.resultText||(card.cycle.result==='TIE'?'Match tied':winner?`${winner} won`:null);
 if(!result)return null;let rendered=result;if(language==='hi'){if(result==='Match tied')rendered='मैच बराबर रहा';else{const margin=/^(.+) won by (\d+) (runs?|wickets?)$/.exec(result),simple=/^(.+) won$/.exec(result);if(margin)rendered=`${margin[1]} ${margin[2]} ${margin[3].startsWith('wicket')?'विकेट':'रन'} से जीती`;else if(simple)rendered=`${simple[1]} जीती`}}const end=/[.!?।]$/.test(rendered)?rendered:`${rendered}${language==='hi'?'।':'.'}`;
 return style==='RESULT_FIRST'?`${end} ${scores}`:`${scores} ${end}`;
}

/** G2: AI-written innings summary. The provider receives DB-computed facts
 * only and returns prose constrained to them (length-capped, exactly three
 * highlights); the deterministic recorded-balls text remains the fallback. */
const cleanSummaryText = (value, max) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= max ? trimmed : null;
};

export function parseInningsSummaryJson(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const headline = cleanSummaryText(value.headline, 90);
  const summary = cleanSummaryText(value.summary, 400);
  if (!headline || !summary || !Array.isArray(value.highlights) || value.highlights.length !== 3) return null;
  const highlights = value.highlights.map(h => cleanSummaryText(h, 160));
  if (highlights.some(h => !h)) return null;
  return {headline, summary, highlights};
}

export function inningsSummaryPrompt(facts) {
  return {
    system: 'You write a brief neutral summary of one simulated cricket innings using ONLY the facts provided. Never invent players, scores or events, and never change a number. Return only JSON with headline (max 90 characters), summary (max 400 characters) and highlights (exactly 3 strings, max 160 characters each). English only.',
    text: JSON.stringify({
      team: facts.team, runs: facts.runs, wickets: facts.wickets, overs: facts.overs,
      topScorers: facts.topScorers, topBowler: facts.topBowler, bestOver: facts.bestOver, boundaries: facts.boundaries
    })
  };
}

export async function generateInningsSummary(generateJson, facts) {
  const {system, text} = inningsSummaryPrompt(facts);
  const value = await generateJson({system, text, schema: {type: 'OBJECT', properties: {headline: {type: 'STRING'}, summary: {type: 'STRING'}, highlights: {type: 'ARRAY', items: {type: 'STRING'}}}, required: ['headline', 'summary', 'highlights']}, maxTokens: 220});
  const parsed = parseInningsSummaryJson(value);
  if (!parsed) throw Error('Invalid innings summary');
  return parsed;
}

/** Recorded-facts collector shared by the AI prompt and the fallback builder. */
export async function collectInningsFacts(db, inningsId) {
  const innings = await db.innings.findUnique({where: {id: inningsId}, include: {rel_batting_team_id: {select: {id: true, name: true}}}});
  if (!innings || innings.status !== 'COMPLETED') return null;
  const stats = await db.playerInningsStat.findMany({where: {innings_id: inningsId}});
  const nameOf = async id => {
    const player = await db.player.findUnique({where: {id}, select: {name: true}});
    return player?.name ?? 'Unknown player';
  };
  const batting = [...stats]
    .filter(s => s.balls_faced > 0)
    .sort((a, b) => b.runs - a.runs || a.player_id.localeCompare(b.player_id))
    .slice(0, 3);
  const topScorers = [];
  for (const s of batting) topScorers.push({name: await nameOf(s.player_id), runs: s.runs, balls: s.balls_faced});
  const bowling = [...stats]
    .filter(s => s.wickets > 0)
    .sort((a, b) => b.wickets - a.wickets || a.player_id.localeCompare(b.player_id))[0];
  const topBowler = bowling ? {name: await nameOf(bowling.player_id), wickets: bowling.wickets, runsConceded: bowling.runs_conceded} : null;
  const bestOverRow = await db.over.findFirst({where: {innings_id: inningsId, status: 'COMPLETE'}, orderBy: [{runs: 'desc'}, {over_no: 'asc'}], select: {over_no: true, runs: true}});
  const fours = stats.reduce((n, s) => n + s.fours, 0);
  const sixes = stats.reduce((n, s) => n + s.sixes, 0);
  return {
    team: innings.rel_batting_team_id?.name ?? 'Unknown team',
    runs: innings.runs, wickets: innings.wickets, legalBalls: innings.legal_balls,
    overs: `${Math.floor(innings.legal_balls / 6)}.${innings.legal_balls % 6}`,
    topScorers, topBowler,
    bestOver: bestOverRow ? {overNo: bestOverRow.over_no, runs: bestOverRow.runs} : null,
    boundaries: {fours, sixes, total: fours + sixes}
  };
}
