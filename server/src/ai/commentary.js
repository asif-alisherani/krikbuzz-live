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
 const value=await generateJson({system:'Compose a concise cricket commentary line using only the supplied committed delivery facts. Choose one lead, one outcome and one closing from the allowed lists. Never invent players, scores, match situations, actions, emotions or details. Always use English only — never Hindi or Hinglish. Return exactly the three requested fields.',text:JSON.stringify({ball:facts,leads:commentaryLeads,outcomes:options,closings:commentaryClosings}),schema:{type:'OBJECT',properties:{lead:{type:'STRING',enum:commentaryLeads},outcome:{type:'STRING',enum:options},closing:{type:'STRING',enum:commentaryClosings}},required:['lead','outcome','closing']},maxTokens:64});
 if(!value||Object.keys(value).length!==3||!commentaryLeads.includes(value.lead)||!options.includes(value.outcome)||!commentaryClosings.includes(value.closing))throw Error('Unverified commentary');
 return (value.lead==='NONE'?'':value.lead)+value.outcome+(value.closing==='NONE'?'':value.closing);
}}
