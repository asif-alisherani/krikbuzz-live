import {factualCommentary} from '../ai/factual-commentary.js';
import {applyDelivery,oversString,runRate,predictionPoints,chaseResult} from '../scoring/reducer.js';
import {planFixture,saveFixtureTx} from '../fixtures/fixture-planner.js';
import {generateFixtureBall} from '../scoring/contextual-delivery.js';
const code={'0-5':'LOW','6-10':'MID','11+':'HIGH'};
const apiBucket={LOW:'0-5',MID:'6-10',HIGH:'11+'};

/** Weighted random sample. A provided RNG lets unit tests drive every outcome. */
export function generateBall(random=Math.random){const n=random();if(n<.04)return {batRuns:0,extraRuns:1,extraType:'WIDE',wicketType:null};if(n<.06)return {batRuns:0,extraRuns:1,extraType:'NO_BALL',wicketType:null};if(n<.12)return {batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'};const runs=n<.42?0:n<.68?1:n<.78?2:n<.80?3:n<.95?4:6;return {batRuns:runs,extraRuns:0,extraType:null,wicketType:null}}
async function openInnings(tx,match,cycle,inningsNo,now,target=null){
 const batting=inningsNo===1?match.team_a_id:match.team_b_id,bowling=inningsNo===1?match.team_b_id:match.team_a_id;
 const snapshots=await tx.matchLineup.findMany({where:{cycle_id:cycle.id},orderBy:{batting_order:'asc'}});let batters,bowlers;
 if(snapshots.length){
  const battingXI=snapshots.filter(p=>p.team_id===batting),bowlingXI=snapshots.filter(p=>p.team_id===bowling);
  if(battingXI.length!==11||bowlingXI.length!==11)throw Error('Incomplete saved playing XIs');
  batters=battingXI.map(p=>({id:p.player_id}));bowlers=bowlingXI.filter(p=>p.bowling_order!==null).sort((a,b)=>a.bowling_order-b.bowling_order).map(p=>({id:p.player_id}));
  if(bowlers.length!==5)throw Error('Incomplete saved bowling order');
 }else{
  [batters,bowlers]=await Promise.all([tx.player.findMany({where:{team_id:batting},orderBy:{batting_order:'asc'}}),tx.player.findMany({where:{team_id:bowling},orderBy:{batting_order:'asc'}})]);
  if(batters.length!==11||bowlers.length!==11)throw Error('A legacy simulated team must contain 11 seeded players');
  bowlers=[...bowlers].reverse();
 }
 const innings=await tx.innings.create({data:{match_id:match.id,cycle_id:cycle.id,innings_no:inningsNo,ordinal:match.last_innings_ordinal+1,batting_team_id:batting,bowling_team_id:bowling,status:'LIVE',target,striker_id:batters[0].id,non_striker_id:batters[1].id,bowler_id:bowlers[0].id,next_batter_index:2,started_at:now}});
 const over=await tx.over.create({data:{innings_id:innings.id,match_id:match.id,over_no:1,bowler_id:bowlers[0].id}});
 await tx.match.update({where:{id:match.id},data:{status:'LIVE',current_innings_id:innings.id,prediction_over_id:over.id,last_innings_ordinal:innings.ordinal}});
 return innings;
}
async function copyContinuityFixture(tx,cycle,last,random){
 const [teams,players,fixture]=await Promise.all([tx.matchCycleTeam.findMany({where:{cycle_id:last.id},orderBy:{side:'asc'}}),tx.matchLineup.findMany({where:{cycle_id:last.id},orderBy:{batting_order:'asc'}}),tx.matchFixtureDetail.findUnique({where:{cycle_id:last.id}})]);
 if(teams.length!==2||players.length!==22||!fixture||teams.some(t=>players.filter(p=>p.team_id===t.team_id).length!==11))throw Error('Previous fixture snapshots are incomplete');
 const pick=()=>{const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid fixture random source');return n};
 const tossWinnerId=teams[Math.floor(pick()*2)].team_id,tossDecision=pick()<0.5?'BAT':'BOWL',batsFirst=tossDecision==='BAT'?tossWinnerId:teams.find(t=>t.team_id!==tossWinnerId).team_id;
 await tx.matchCycleTeam.createMany({data:teams.map(t=>({cycle_id:cycle.id,team_id:t.team_id,side:t.side,bats_first:t.team_id===batsFirst,team_name_snapshot:t.team_name_snapshot,short_name_snapshot:t.short_name_snapshot,logo_url_snapshot:t.logo_url_snapshot}))});
 await tx.matchFixtureDetail.create({data:{cycle_id:cycle.id,venue:fixture.venue,pitch:fixture.pitch,toss_winner_id:tossWinnerId,toss_decision:tossDecision}});
 await tx.matchLineup.createMany({data:players.map(({cycle_id,...p})=>({...p,cycle_id:cycle.id}))});
 return {batsFirst,chasing:teams.find(t=>t.team_id!==batsFirst).team_id};
}
async function openCycle(tx,match,now,{fictionalFixtures=false,random=Math.random}={}){
 const last=await tx.matchCycle.findFirst({where:{match_id:match.id},orderBy:{cycle_no:'desc'}});
 // Once a stream uses fictional snapshots, retain that mode across restarts.
 const continuing=last?!!await tx.matchFixtureDetail.findUnique({where:{cycle_id:last.id},select:{cycle_id:true}}):false;
 if(!fictionalFixtures&&!continuing){const cycle=await tx.matchCycle.create({data:{match_id:match.id,cycle_no:(last?.cycle_no||0)+1,overs_limit:match.overs_limit,status:'LIVE',started_at:now}});return openInnings(tx,match,cycle,1,now)}
 if(match.overs_limit>5)throw Error('Fictional fixture mode requires at most five overs per innings');
 // Match row is already locked. Lock candidates before choosing so an admin cannot
 // deactivate or transfer a selected player between planning and snapshot creation.
 await tx.$queryRaw`SELECT id FROM teams WHERE is_fictional_pool AND is_active ORDER BY id FOR SHARE`;
 await tx.$queryRaw`SELECT p.id FROM players p JOIN teams t ON t.id=p.team_id WHERE t.is_fictional_pool AND t.is_active AND p.is_active ORDER BY p.id FOR SHARE OF p`;
 const teams=await tx.team.findMany({where:{is_fictional_pool:true,is_active:true}}),players=await tx.player.findMany({where:{team_id:{in:teams.map(t=>t.id)},is_active:true}});
 let previousPair=null;if(last){const prior=await tx.matchCycleTeam.findMany({where:{cycle_id:last.id},select:{team_id:true}});if(prior.length===2)previousPair=prior.map(t=>t.team_id);else {const i=await tx.innings.findFirst({where:{cycle_id:last.id},orderBy:{innings_no:'asc'},select:{batting_team_id:true,bowling_team_id:true}});if(i)previousPair=[i.batting_team_id,i.bowling_team_id]}}
 let plan;try{plan=planFixture({teams,players,previousPair,random})}catch(e){if(e.code!=='FIXTURE_POOL_UNAVAILABLE')throw e;
  // Continuity takes precedence only when non-repeating rotation is impossible.
  // The mode is durable and exposed publicly so the exception is never hidden.
  if(!continuing){const cycle=await tx.matchCycle.create({data:{match_id:match.id,cycle_no:(last?.cycle_no||0)+1,overs_limit:match.overs_limit,status:'LIVE',started_at:now,rotation_mode:'FALLBACK_LEGACY'}});return openInnings(tx,match,cycle,1,now)}
  let cycle=await tx.matchCycle.create({data:{match_id:match.id,cycle_no:last.cycle_no+1,overs_limit:match.overs_limit,status:'SCHEDULED',rotation_mode:'FALLBACK_REUSE'}});
  const fallback=await copyContinuityFixture(tx,cycle,last,random);
  match=await tx.match.update({where:{id:match.id},data:{team_a_id:fallback.batsFirst,team_b_id:fallback.chasing}});
  cycle=await tx.matchCycle.update({where:{id:cycle.id},data:{status:'LIVE',started_at:now}});
  return openInnings(tx,match,cycle,1,now);
 }
 let cycle=await tx.matchCycle.create({data:{match_id:match.id,cycle_no:(last?.cycle_no||0)+1,overs_limit:match.overs_limit,status:'SCHEDULED',rotation_mode:'ROTATED'}});
 await saveFixtureTx(tx,cycle.id,plan);
 const chasing=plan.teams.find(t=>t.teamId!==plan.batsFirstTeamId).teamId;
 match=await tx.match.update({where:{id:match.id},data:{team_a_id:plan.batsFirstTeamId,team_b_id:chasing}});
 cycle=await tx.matchCycle.update({where:{id:cycle.id},data:{status:'LIVE',started_at:now}});
 return openInnings(tx,match,cycle,1,now);
}
async function settle(tx,overId,status,bucket,now){const pending={over_id:overId,status:'PENDING'};if(status==='VOID'){await tx.prediction.updateMany({where:pending,data:{status:'VOID',settled_at:now}});return}const groups=await tx.prediction.groupBy({by:['bucket'],where:pending});for(const group of groups){await tx.prediction.updateMany({where:{...pending,bucket:group.bucket},data:{status:'SCORED',points:predictionPoints(apiBucket[group.bucket],bucket),settled_at:now}})}}
async function stats(tx,inningsId,playerId,changes){const where={innings_id_player_id:{innings_id:inningsId,player_id:playerId}};const create={innings_id:inningsId,player_id:playerId},update={};for(const [k,v] of Object.entries(changes)){if(k==='dismissal_ball_id'){create[k]=v;update[k]=v}else {create[k]=v;update[k]={increment:v}}}await tx.playerInningsStat.upsert({where,create,update})}
// Each opened over is queued once, in the same transaction as the match pointer.
async function queuePredictionOpportunity(tx,matchId,previousOverId,seq=null){
 const m=await tx.match.findUnique({where:{id:matchId},select:{prediction_over_id:true}});const overId=m?.prediction_over_id;if(!overId||overId===previousOverId)return;
 await tx.outboxEvent.createMany({data:[{match_id:matchId,event_type:'PUSH_PREDICTION_REQUESTED',ball_seq:seq,payload:{overId},idempotency_key:`push-prediction:${overId}`}],skipDuplicates:true});
}
/** One atomic tick. When enabled, lock simulator policy before match and over. Caller holds leadership. */
export async function simulatorTick(db,{matchId='demo',intervalMs=2500,matchGapMs=0,now=new Date(),makeBall=null,fictionalFixtures=false,random=Math.random,summaryAiEnabled=false,visualSimulationEnabled=false,enforcePausePolicy=false,transactionTimeoutMs=10000}={}){
 if(!Number.isSafeInteger(intervalMs)||intervalMs<1||!Number.isSafeInteger(matchGapMs)||matchGapMs<0||matchGapMs>300000||!Number.isFinite(now.getTime())||makeBall!==null&&typeof makeBall!=='function'||typeof random!=='function')throw Error('Invalid simulator options');
 if(!Number.isSafeInteger(transactionTimeoutMs)||transactionTimeoutMs<1000||transactionTimeoutMs>60000)throw Error('Invalid simulator transaction timeout');
 let policyVersion=null;
 const result=await db.$transaction(async tx=>{
  if(enforcePausePolicy&&matchId==='demo'){
   const rows=await tx.$queryRaw`SELECT desired_enabled,version FROM service_policies WHERE service_key='simulator' FOR UPDATE`;
   if(rows.length!==1)throw Error('Simulator policy unavailable');
   policyVersion=rows[0].version;if(rows[0].desired_enabled===false)return {status:'paused'};
  }
  const locked=await tx.$queryRaw`SELECT id FROM matches WHERE id=${matchId} FOR UPDATE`;if(!locked.length)throw Error('Demo match not seeded');
  let match=await tx.match.findUnique({where:{id:matchId}});if(match.next_ball_at && match.next_ball_at>now)return {status:'not_due'};
  if(!match.current_innings_id){await openCycle(tx,match,now,{fictionalFixtures,random});await queuePredictionOpportunity(tx,matchId,match.prediction_over_id);await tx.match.update({where:{id:matchId},data:{next_ball_at:new Date(now.getTime()+intervalMs)}});return {status:'initialized'}}
  const previousPredictionOverId=match.prediction_over_id;
  const innings=await tx.innings.findUnique({where:{id:match.current_innings_id}});if(!innings||innings.status!=='LIVE')throw Error('Current innings is not live');
  const cycle=await tx.matchCycle.findUnique({where:{id:innings.cycle_id}});const overNo=Math.floor(innings.legal_balls/6)+1;
  const over=await tx.over.findUnique({where:{innings_id_over_no:{innings_id:innings.id,over_no:overNo}}});if(!over||!['OPEN','STARTED'].includes(over.status))throw Error('Current over not open/started');
  await tx.$queryRaw`SELECT id FROM overs WHERE id=${over.id}::uuid FOR UPDATE`;
  const scoreState={runs:innings.runs,wickets:innings.wickets,legalBalls:innings.legal_balls,oversLimit:cycle.overs_limit,target:innings.target};let delivery;
  if(makeBall)delivery=makeBall();else{
   const fixture=await tx.matchFixtureDetail.findUnique({where:{cycle_id:cycle.id},select:{pitch:true}});
   if(!fixture)delivery=generateBall(random);else{
    const participants=await tx.matchLineup.findMany({where:{cycle_id:cycle.id,player_id:{in:[innings.striker_id,innings.bowler_id]}}});
    const batter=participants.find(p=>p.player_id===innings.striker_id&&p.team_id===innings.batting_team_id),bowler=participants.find(p=>p.player_id===innings.bowler_id&&p.team_id===innings.bowling_team_id);
    if(!batter||!bowler)throw Error('Delivery participants missing from saved playing XIs');
    delivery=generateFixtureBall({batter:{battingSkill:batter.batting_skill_snapshot,aggression:batter.aggression_snapshot,consistency:batter.consistency_snapshot},bowler:{bowlingSkill:bowler.bowling_skill_snapshot,bowlingStyle:bowler.bowling_style_snapshot},pitch:fixture.pitch,score:scoreState},random);
   }
  }
  const reduced=applyDelivery(scoreState,{runs:over.runs,legalBalls:over.legal_balls},delivery);
  const e=reduced.event,seq=match.last_seq+1n;if(seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds JSON safe integer');
  const after={runs:reduced.score.runs,wickets:reduced.score.wickets,legalBalls:reduced.score.legalBalls,overs:oversString(reduced.score.legalBalls),runRate:runRate(reduced.score.runs,reduced.score.legalBalls),inningsComplete:reduced.inningsComplete};
  // Open overs are locked by the first delivery, including a wide/no-ball.
  if(over.status==='OPEN'){await tx.match.update({where:{id:match.id},data:{prediction_over_id:null}});await tx.over.update({where:{id:over.id},data:{status:'STARTED',started_at:now}})}
  const ball=await tx.ball.create({data:{match_id:match.id,innings_id:innings.id,over_id:over.id,seq,legal:e.legal,ball_in_over:e.ballInOver,bat_runs:e.batRuns,extra_runs:e.extraRuns,extra_type:e.extraType,wicket_type:e.wicketType,batter_id:innings.striker_id,non_striker_id:innings.non_striker_id,bowler_id:innings.bowler_id,dismissed_player_id:e.wicketType?innings.striker_id:null,score_after:after}});
  await tx.commentary.create({data:{ball_id:ball.id,status:'READY',source:'FALLBACK',text:factualCommentary({bat_runs:e.batRuns,extra_runs:e.extraRuns,extra_type:e.extraType,wicket_type:e.wicketType}),ai_job_status:'PENDING'}});
  await stats(tx,innings.id,innings.striker_id,{runs:e.batRuns,balls_faced:e.extraType==='WIDE'?0:1,fours:e.batRuns===4?1:0,sixes:e.batRuns===6?1:0,...(e.wicketType?{dismissal_ball_id:ball.id}:{})});
  await stats(tx,innings.id,innings.bowler_id,{runs_conceded:e.totalRuns,legal_balls_bowled:e.legal?1:0,wickets:e.wicketType?1:0});
  if(reduced.over.status==='COMPLETE'&&reduced.over.runs===0)await tx.playerInningsStat.update({where:{innings_id_player_id:{innings_id:innings.id,player_id:innings.bowler_id}},data:{maidens:{increment:1}}});
  let striker=innings.striker_id,nonStriker=innings.non_striker_id,next=innings.next_batter_index;
  if(e.wicketType && !reduced.inningsComplete){const lineupPlayer=await tx.matchLineup.findUnique({where:{cycle_id_team_id_batting_order:{cycle_id:cycle.id,team_id:innings.batting_team_id,batting_order:next+1}}});const newPlayer=lineupPlayer?{id:lineupPlayer.player_id}:await tx.player.findFirst({where:{team_id:innings.batting_team_id,batting_order:next+1}});if(!newPlayer)throw Error('Next batter missing');striker=newPlayer.id;next++}
  const running=e.extraType==='WIDE'?e.extraRuns-1:e.batRuns;if(running%2)[striker,nonStriker]=[nonStriker,striker];if(reduced.over.status==='COMPLETE')[striker,nonStriker]=[nonStriker,striker];
  await tx.over.update({where:{id:over.id},data:{runs:reduced.over.runs,legal_balls:reduced.over.legalBalls,status:reduced.over.status,actual_bucket:reduced.over.actualBucket?code[reduced.over.actualBucket]:null,...(reduced.over.status==='COMPLETE'||reduced.over.status==='VOID'?{completed_at:now}:{})}});
  await tx.innings.update({where:{id:innings.id},data:{runs:after.runs,wickets:after.wickets,legal_balls:after.legalBalls,striker_id:striker,non_striker_id:nonStriker,next_batter_index:next,...(reduced.inningsComplete?{status:'COMPLETED',ended_at:now}:{})}});
  if(reduced.over.status==='COMPLETE'||reduced.over.status==='VOID')await settle(tx,over.id,reduced.over.status==='VOID'?'VOID':'SCORED',reduced.over.actualBucket,now);
  const lifecycle=[];let nextCycleId=null;
  if(seq===1n)lifecycle.push({type:'MATCH_STARTED',cycle:cycle.cycle_no,innings:1},{type:'INNINGS_STARTED',cycle:cycle.cycle_no,innings:1,battingTeamId:innings.batting_team_id,target:null});
  let nextPointer=null;
  if(!reduced.inningsComplete){
    // Keep one upcoming OPEN over while the current one is underway.
    const targetNo=overNo+1;
    if(targetNo<=cycle.overs_limit){let upcoming=await tx.over.findUnique({where:{innings_id_over_no:{innings_id:innings.id,over_no:targetNo}}});if(!upcoming){const saved=await tx.matchLineup.findFirst({where:{cycle_id:cycle.id,team_id:innings.bowling_team_id,bowling_order:targetNo}});let bowlerId=saved?.player_id;if(!bowlerId){const hasSnapshot=await tx.matchFixtureDetail.findUnique({where:{cycle_id:cycle.id},select:{cycle_id:true}});if(hasSnapshot)throw Error('Saved bowling option missing');const bowlers=await tx.player.findMany({where:{team_id:innings.bowling_team_id},orderBy:{batting_order:'asc'}});bowlerId=bowlers[(11-((targetNo-1)%11)-1)]?.id}if(!bowlerId)throw Error('Next bowler missing');upcoming=await tx.over.create({data:{innings_id:innings.id,match_id:match.id,over_no:targetNo,bowler_id:bowlerId}})}nextPointer=upcoming.id}
    if(reduced.over.status==='COMPLETE'){const upcoming=await tx.over.findUnique({where:{innings_id_over_no:{innings_id:innings.id,over_no:overNo+1}}});if(!upcoming)throw Error('Next over missing');await tx.innings.update({where:{id:innings.id},data:{bowler_id:upcoming.bowler_id}});nextPointer=upcoming.id}
    await tx.match.update({where:{id:match.id},data:{prediction_over_id:nextPointer}});
  }else{
    const future=await tx.over.findMany({where:{innings_id:innings.id,status:'OPEN'}});for(const pending of future){await tx.over.update({where:{id:pending.id},data:{status:'VOID',completed_at:now}});await settle(tx,pending.id,'VOID',null,now)}
    await tx.match.update({where:{id:match.id},data:{prediction_over_id:null,current_innings_id:null}});
    lifecycle.push({type:'INNINGS_COMPLETED',cycle:cycle.cycle_no,innings:innings.innings_no,battingTeamId:innings.batting_team_id,score:after});
    if(innings.innings_no===1){const nextInnings=await openInnings(tx,match,cycle,2,now,after.runs+1);lifecycle.push({type:'INNINGS_STARTED',cycle:cycle.cycle_no,innings:2,battingTeamId:nextInnings.batting_team_id,target:nextInnings.target})}else{
     const first=await tx.innings.findFirstOrThrow({where:{cycle_id:cycle.id,innings_no:1}});const result=chaseResult(first.runs,after.runs,innings.target,true);const winner=result==='TIE'?null:result==='CHASING_TEAM_WINS'?innings.batting_team_id:first.batting_team_id;
     const winnerSnapshot=winner?await tx.matchCycleTeam.findFirst({where:{cycle_id:cycle.id,team_id:winner},select:{team_name_snapshot:true}}):null;
     const winnerTeam=winner&&!winnerSnapshot?await tx.team.findUniqueOrThrow({where:{id:winner},select:{name:true}}):null;
     const winnerName=winnerSnapshot?.team_name_snapshot||winnerTeam?.name;
     const resultText=result==='TIE'?'Match tied':result==='CHASING_TEAM_WINS'?`${winnerName} won by ${10-after.wickets} wicket${10-after.wickets===1?'':'s'}`:`${winnerName} won by ${first.runs-after.runs} run${first.runs-after.runs===1?'':'s'}`;
     const resultType=result==='TIE'?'TIE':winner===first.batting_team_id?'TEAM_A_WIN':'TEAM_B_WIN';
     const unsettled=await tx.prediction.count({where:{status:'PENDING',rel_over_id:{rel_innings_id:{cycle_id:cycle.id}}}});if(unsettled)throw Error('Cannot finalize cycle with pending predictions');
     await tx.matchCycle.update({where:{id:cycle.id},data:{status:'COMPLETED',ended_at:now,winner_team_id:winner,result_type:resultType,result_text:resultText}});
     await tx.$executeRaw`INSERT INTO cycle_finalizations (cycle_id,match_id,final_ball_seq,finalized_at) VALUES (${cycle.id}::uuid,${match.id},${seq},${now})`;
     await tx.$executeRaw`INSERT INTO cycle_leaderboard_snapshots (cycle_id,user_id,display_name,rank,total_points,scored_predictions,correct_predictions) SELECT l.cycle_id,l.user_id,u.display_name,l.rank,l.total_points,l.scored_predictions,l.correct_predictions FROM cycle_leaderboard l JOIN users u ON u.id=l.user_id WHERE l.cycle_id=${cycle.id}::uuid`;
     lifecycle.push({type:'MATCH_COMPLETED',cycle:cycle.cycle_no,result:resultType,resultText,winnerTeamId:winner,firstInnings:{teamId:first.batting_team_id,runs:first.runs,wickets:first.wickets,legalBalls:first.legal_balls},secondInnings:{teamId:innings.batting_team_id,runs:after.runs,wickets:after.wickets,legalBalls:after.legalBalls}});
     match=await tx.match.findUnique({where:{id:match.id}});const nextInnings=await openCycle(tx,match,now,{fictionalFixtures,random});const nextCycle=await tx.matchCycle.findUniqueOrThrow({where:{id:nextInnings.cycle_id}});nextCycleId=nextCycle.id;
     lifecycle.push({type:'MATCH_STARTED',cycle:nextCycle.cycle_no,innings:1,rotationMode:nextCycle.rotation_mode},{type:'INNINGS_STARTED',cycle:nextCycle.cycle_no,innings:1,battingTeamId:nextInnings.batting_team_id,target:null});
    }
  }
  for(let i=0;i<lifecycle.length;i++){const event=lifecycle[i],eventCycle=event.cycle===cycle.cycle_no?cycle.id:nextCycleId;await tx.$executeRaw`INSERT INTO match_lifecycle_events (match_id,ball_seq,event_order,event_type,cycle_id,payload) VALUES (${match.id},${seq},${i}::smallint,${event.type},${eventCycle}::uuid,${JSON.stringify(event)}::jsonb)`}
  const payload={type:'ball',matchId:match.id,seq:Number(seq),innings:innings.ordinal,over:over.over_no,ball:e.ballInOver,legal:e.legal,runs:e.totalRuns,batRuns:e.batRuns,extras:e.extraRuns,wicket:!!e.wicketType,score:after};
  await tx.outboxEvent.createMany({data:[{match_id:match.id,event_type:'BALL_COMMITTED',ball_seq:seq,payload,idempotency_key:`ball:${match.id}:${seq}`},{match_id:match.id,event_type:'COMMENTARY_REQUESTED',ball_seq:seq,payload:{ballId:ball.id,seq:Number(seq)},idempotency_key:`commentary:${ball.id}`},...(visualSimulationEnabled?[{match_id:match.id,event_type:'VISUAL_REQUESTED',ball_seq:seq,payload:{ballId:ball.id},idempotency_key:`visual:${ball.id}`}]:[]),...(e.wicketType?[{match_id:match.id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:seq,payload:{ballId:ball.id,seq:Number(seq)},idempotency_key:`push-wicket:${ball.id}`}]:[]),...(lifecycle.some(x=>x.type==='MATCH_COMPLETED')?[{match_id:match.id,event_type:'PUSH_RESULT_REQUESTED',ball_seq:seq,payload:{cycle:cycle.cycle_no,seq:Number(seq)},idempotency_key:`push-result:${cycle.id}`}]:[]),...(summaryAiEnabled&&lifecycle.some(x=>x.type==='MATCH_COMPLETED')?[{match_id:match.id,event_type:'MATCH_SUMMARY_REQUESTED',ball_seq:seq,payload:{cycle:cycle.cycle_no},idempotency_key:`match-summary:${cycle.id}`}]:[]),...(summaryAiEnabled&&lifecycle.some(x=>x.type==='INNINGS_COMPLETED')?[{match_id:match.id,event_type:'INNINGS_SUMMARY_REQUESTED',ball_seq:seq,payload:{inningsId:innings.id},idempotency_key:`innings-summary:${innings.id}`}]:[])]});
  await queuePredictionOpportunity(tx,match.id,previousPredictionOverId,seq);
  await tx.match.update({where:{id:match.id},data:{last_seq:seq,next_ball_at:new Date(now.getTime()+(lifecycle.some(x=>x.type==='MATCH_COMPLETED')?Math.max(intervalMs,matchGapMs):intervalMs)),version:{increment:1}}});
  return {status:'committed',seq:Number(seq),inningsComplete:reduced.inningsComplete};
 },{timeout:transactionTimeoutMs});
 return policyVersion===null?result:{...result,policyVersion};
}
