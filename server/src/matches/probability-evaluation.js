import {estimateWin} from './probability-model.js';
import {probabilityModels} from './probability-context.js';
// Offline replay is not a record of predictions actually displayed to users.
export function evaluateRecordedCycle(cycle,innings,balls,fixture,lineups,estimate=estimateWin,milestones=[15]){
 const invalid=reason=>({reason,points:[]});
 if(cycle.status!=='COMPLETED'||cycle.overs_limit!==5)return invalid('unsupported_cycle');
 const ordered=[...innings].sort((a,b)=>a.innings_no-b.innings_no);
 if(ordered.length!==2||ordered[0].innings_no!==1||ordered[1].innings_no!==2||ordered.some(i=>i.status!=='COMPLETED'))return invalid('incomplete_innings');
 const [first,second]=ordered;if(first.batting_team_id!==second.bowling_team_id||first.bowling_team_id!==second.batting_team_id||second.target!==first.runs+1||first.target!==null)return invalid('inconsistent_teams_or_target');
 if(first.batting_team_id===first.bowling_team_id)return invalid('inconsistent_teams_or_target');
 if(balls.length>1000)return invalid('delivery_limit');
 const sorted=[...balls].sort((a,b)=>a.seq<b.seq?-1:a.seq>b.seq?1:0);
 if(!sorted.length||sorted.some((b,n)=>typeof b.seq!=='bigint'||b.seq>BigInt(Number.MAX_SAFE_INTEGER)||n&&b.seq!==sorted[n-1].seq+1n))return invalid('delivery_gap');
 let switched=false;for(const b of sorted){if(b.innings_id===second.id)switched=true;else if(b.innings_id!==first.id||switched)return invalid('delivery_order');}
 const models=probabilityModels(fixture,lineups,[first.batting_team_id,first.bowling_team_id]);if(!models)return invalid('incomplete_fixture');
 const checkpoints=[];
 for(const inning of ordered){const rows=sorted.filter(b=>b.innings_id===inning.id);if(!rows.length)return invalid('missing_deliveries');let runs=0,wickets=0,legalBalls=0;const inningsCheckpoints=[];
  for(const b of rows){
   if(legalBalls>=30||wickets>=10||(inning.innings_no===2&&runs>=inning.target))return invalid('deliveries_after_end');
   runs+=b.bat_runs+b.extra_runs;wickets+=b.wicket_type!==null?1:0;legalBalls+=b.legal?1:0;
   if(!b.score_after||b.score_after.runs!==runs||b.score_after.wickets!==wickets||b.score_after.legalBalls!==legalBalls||legalBalls>30)return invalid('inconsistent_delivery_score');
   if(b.legal&&milestones.includes(legalBalls)&&wickets<10&&legalBalls<30&&(inning.innings_no===1||runs<inning.target))inningsCheckpoints.push({inningsNo:inning.innings_no,runs,wickets,legalBalls,oversLimit:5,target:inning.target,firstModel:models.firstModel,secondModel:models.secondModel,seed:`${cycle.id}:${b.seq}`});
  }
  if(runs!==inning.runs||wickets!==inning.wickets||legalBalls!==inning.legal_balls)return invalid('inconsistent_innings_totals');
  if(inning.innings_no===1&&legalBalls<30&&wickets<10||inning.innings_no===2&&legalBalls<30&&wickets<10&&runs<inning.target)return invalid('premature_innings_end');
  checkpoints.push(...inningsCheckpoints);
 }
 const outcome=second.runs>first.runs?'second':second.runs===first.runs?'tie':'first';
 const expectedWinner=outcome==='tie'?null:outcome==='first'?first.batting_team_id:second.batting_team_id;const expectedResult=outcome==='tie'?'TIE':outcome==='first'?'TEAM_A_WIN':'TEAM_B_WIN';if(cycle.result_type!==expectedResult||cycle.winner_team_id!==expectedWinner)return invalid('inconsistent_result');
 return {reason:null,modelKind:models.modelKind,points:checkpoints.map(input=>{const e=estimate(input),p=[e.firstPercent/100,e.secondPercent/100,e.tiePercent/100],actual=['first','second','tie'].map(x=>Number(x===outcome));return {stage:input.inningsNo===1?'first':'chase',legalBalls:input.legalBalls,firstProbability:p[0],tieProbability:p[2],secondProbability:p[1],secondWon:actual[1],brier:p.reduce((sum,x,i)=>sum+(x-actual[i])**2,0)}})};
}
export function summarizeEvaluation(results){
 const skipped={};const groups={};let accepted=0;for(const r of results){if(r.reason){skipped[r.reason]=(skipped[r.reason]||0)+1;continue}accepted++;for(const p of r.points){const key=`${r.modelKind}:${p.stage}`;(groups[key]??=[]).push(p)}}
 const rounded=(x,d=4)=>Number(x.toFixed(d));const output={};for(const [key,rows] of Object.entries(groups)){output[key]={checkpoints:rows.length,meanMulticlassBrier:rounded(rows.reduce((s,x)=>s+x.brier,0)/rows.length),buckets:Array.from({length:5},(_,i)=>{const b=rows.filter(x=>x.secondProbability>=i/5&&(i===4?x.secondProbability<=1:x.secondProbability<(i+1)/5));return {range:`${i*20}-${(i+1)*20}%`,count:b.length,meanPredictedSecondWinPercent:b.length?rounded(100*b.reduce((s,x)=>s+x.secondProbability,0)/b.length,1):null,observedSecondWinPercent:b.length?rounded(100*b.reduce((s,x)=>s+x.secondWon,0)/b.length,1):null}})}}
 return {cyclesExamined:results.length,cyclesAccepted:accepted,skipped,groups:output};
}
