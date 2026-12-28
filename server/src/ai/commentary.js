/**
 * Assemble safe, compositional commentary from a model-selected lead-in, exact
 * fact and neutral ending. The model sees only the committed delivery facts.
 * The strict vocabulary trades creative freedom for factual verification.
 */
export function commentaryOptions(ball){const r=ball.bat_runs,x=ball.extra_runs;if(ball.wicket_type)return ['Wicket! The batter is dismissed.','A wicket falls on this delivery.'];if(ball.extra_type==='WIDE')return [`Wide: ${x} extra run${x===1?'':'s'}.`,`The bowling side concedes ${x} wide${x===1?'':'s'}.`];if(ball.extra_type==='NO_BALL')return [`No-ball: ${x} extra run${x===1?'':'s'} and ${r} off the bat.`,`${r} off the bat, plus ${x} no-ball extra${x===1?'':'s'}.`];if(r===0)return ['Dot ball: no runs scored.','No runs from that delivery.'];return [`${r} run${r===1?'':'s'} scored off the bat.`,`The batter scores ${r} run${r===1?'':'s'}.`]}
/**
 * Commentary is generated in English only — deliberately, to minimise the
 * per-ball provider cost (34k+ calls/day at the 2.5s cadence, and Devanagari
 * output would cost more tokens). Every selectable phrase below is English,
 * so non-English output is impossible by construction. The Hindi UI rendering
 * (client/src/commentary-i18n.js) is a deterministic client-side translation
 * of these fixed templates and consumes no provider tokens.
 */
export const COMMENTARY_LANGUAGE='en';
export const commentaryLeads=['NONE','Here is the delivery: ','The call: ','From that ball: ','The outcome: ','Here is what happened: '];
export const commentaryClosings=['NONE',' That is the result.',' That is the call.',' That is the outcome of the delivery.'];
export function createCommentaryGenerator(generateJson){return async ball=>{
 const options=commentaryOptions(ball),facts={legal:ball.legal,batRuns:ball.bat_runs,extraRuns:ball.extra_runs,extraType:ball.extra_type,wicketType:ball.wicket_type};
 const value=await generateJson({system:'English only. Choose exactly one string from each list. Return JSON keys lead, outcome, closing. Use only the supplied ball facts; invent nothing.',text:JSON.stringify({ball:facts,leads:commentaryLeads,outcomes:options,closings:commentaryClosings}),schema:{type:'OBJECT',properties:{lead:{type:'STRING',enum:commentaryLeads},outcome:{type:'STRING',enum:options},closing:{type:'STRING',enum:commentaryClosings}},required:['lead','outcome','closing']},maxTokens:64});
 if(!value||Object.keys(value).length!==3||!commentaryLeads.includes(value.lead)||!options.includes(value.outcome)||!commentaryClosings.includes(value.closing))throw Error('Unverified commentary');
 return (value.lead==='NONE'?'':value.lead)+value.outcome+(value.closing==='NONE'?'':value.closing);
}}

/** Make one provider call for a group of independent balls, using compact numeric
 * choices. Each output is separately constrained to that ball's validated text.
 * No match-level stats or other user data is sent to the provider. */
export function createBatchedCommentaryGenerator(generateJson) {
 return async balls=>{
  if(!Array.isArray(balls)||balls.length<1||balls.length>10)throw Error('Invalid commentary batch');
  const options=balls.map(commentaryOptions);
  const text=JSON.stringify({leads:commentaryLeads,closings:commentaryClosings,balls:balls.map((b,i)=>({
   i,legal:b.legal,batRuns:b.bat_runs,extraRuns:b.extra_runs,extraType:b.extra_type,wicketType:b.wicket_type,outcomes:options[i]
  }))});
  const value=await generateJson({
   system:'English only. For each ball independently choose zero-based indexes for lead, outcome, closing. Return JSON {"choices":[{"i":0,"lead":0,"outcome":0,"closing":0},...]} with exactly one entry per supplied i. Use only the facts of that ball; do not invent anything.',
   text,schema:{type:'OBJECT',properties:{choices:{type:'ARRAY',items:{type:'OBJECT',properties:{i:{type:'INTEGER'},lead:{type:'INTEGER'},outcome:{type:'INTEGER'},closing:{type:'INTEGER'}},required:['i','lead','outcome','closing']}}},required:['choices']},
   maxTokens:40+balls.length*40
  });
  if(!value||Object.keys(value).length!==1||!Array.isArray(value.choices)||value.choices.length!==balls.length)throw Error('Unverified commentary batch');
  const lines=new Array(balls.length),within=(n,list)=>Number.isInteger(n)&&n>=0&&n<list.length;
  for(const row of value.choices){
   if(!row||Object.keys(row).length!==4||!within(row.i,balls)||lines[row.i]!==undefined||
    !within(row.lead,commentaryLeads)||!within(row.outcome,options[row.i])||!within(row.closing,commentaryClosings))throw Error('Unverified commentary batch item');
   const lead=commentaryLeads[row.lead],closing=commentaryClosings[row.closing];
   lines[row.i]=(lead==='NONE'?'':lead)+options[row.i][row.outcome]+(closing==='NONE'?'':closing);
  }
  return lines;
 }
}

/** Compact AICredits batch: select a grounded wording per delivery in input order.
 * A length mismatch makes positions ambiguous, so reject the entire response.
 * An invalid value in an otherwise aligned response affects only that delivery.
 * No unchecked provider text enters the public feed.
 */
export function createCompactBatchedCommentaryGenerator(generateJson) {
 return async balls=>{
  if(!Array.isArray(balls)||balls.length<1||balls.length>10)throw Error('Invalid commentary batch');
  const options=balls.map(commentaryOptions);
  const text=JSON.stringify({balls:balls.map((b,i)=>({legal:b.legal,batRuns:b.bat_runs,extraRuns:b.extra_runs,extraType:b.extra_type,wicketType:b.wicket_type,wording:options[i]}))});
  const value=await generateJson({
   system:'For each ball in input order, select wording 0 or 1. Return only one object with the key choices and an array of exactly '+balls.length+' integers, each 0 or 1. Use the supplied delivery facts only.',
   text,schema:{type:'OBJECT',properties:{choices:{type:'ARRAY',minItems:balls.length,maxItems:balls.length,items:{type:'INTEGER',enum:[0,1]}}},required:['choices']},
   maxTokens:32+balls.length*6
  });
  if(!value||Object.keys(value).length!==1||!Array.isArray(value.choices)||value.choices.length!==balls.length)throw Error('Unverified commentary batch');
  return value.choices.map((choice,i)=>choice===0||choice===1?options[i][choice]:null);
 };
}
