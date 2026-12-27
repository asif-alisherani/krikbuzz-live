import {aiServiceEnabled,lockAiServiceEnabled} from './service-gate.js';
/** Reserve before calling the provider: at most one provider attempt per cycle, even after crash. */
export async function processMatchSummary(db,generate,{dailyLimit,maxAgeSeconds=120,matchId=null,policyMode='competition'}={}){
 if(!await aiServiceEnabled(db,'summary',policyMode))return 0;
 if(!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>1000||!Number.isInteger(maxAgeSeconds)||maxAgeSeconds<1)throw Error('Invalid summary worker limits');
 const job=await db.$transaction(async tx=>{
  const rows=await tx.$queryRaw`SELECT o.id,o.match_id,o.ball_seq,o.created_at,f.cycle_id,c.result_type FROM outbox_events o LEFT JOIN cycle_finalizations f ON f.match_id=o.match_id AND f.final_ball_seq=o.ball_seq LEFT JOIN match_cycles c ON c.id=f.cycle_id AND c.status='COMPLETED' WHERE o.event_type='MATCH_SUMMARY_REQUESTED' AND o.dispatched_at IS NULL AND (${matchId}::text IS NULL OR o.match_id=${matchId}) ORDER BY o.created_at,o.id FOR UPDATE OF o SKIP LOCKED LIMIT 1`;
  if(!rows.length)return null;const j=rows[0];let error=null;
  if(!j.cycle_id||!j.result_type)error='INVALID_SUMMARY_EVENT';else if(Date.now()-j.created_at.getTime()>maxAgeSeconds*1000)error='SUMMARY_STALE';
  const innings=error?[]:await tx.innings.findMany({where:{cycle_id:j.cycle_id,status:'COMPLETED'},orderBy:{innings_no:'asc'},select:{innings_no:true,runs:true,wickets:true}});
  if(!error&&(innings.length!==2||innings[0].innings_no!==1||innings[1].innings_no!==2))error='SUMMARY_FACTS_UNAVAILABLE';
  if(!error){const q=await tx.$queryRaw`INSERT INTO match_summary_daily_quota(utc_day,attempts) VALUES ((clock_timestamp() AT TIME ZONE 'UTC')::date,1) ON CONFLICT (utc_day) DO UPDATE SET attempts=match_summary_daily_quota.attempts+1 WHERE match_summary_daily_quota.attempts<${dailyLimit} RETURNING attempts`;if(!q.length)error='SUMMARY_DAILY_LIMIT'}
  await tx.outboxEvent.update({where:{id:j.id},data:{dispatched_at:new Date(),attempts:{increment:1},last_error_code:error||'SUMMARY_IN_PROGRESS'}});
  return {id:j.id,cycleId:j.cycle_id,error,facts:error?null:{firstRuns:innings[0].runs,firstWickets:innings[0].wickets,secondRuns:innings[1].runs,secondWickets:innings[1].wickets,result:j.result_type}};
 });
 if(!job)return 0;if(job.error)return 1;
 try{const style=await generate(job.facts);if(!['SCORES_FIRST','RESULT_FIRST'].includes(style))throw Error('Invalid style');await db.$transaction(async tx=>{if(!await lockAiServiceEnabled(tx,'summary',policyMode)){await tx.outboxEvent.update({where:{id:job.id},data:{last_error_code:'SUMMARY_DISABLED_IN_FLIGHT'}});return}await tx.$executeRaw`INSERT INTO match_summary_styles(cycle_id,style) VALUES(${job.cycleId}::uuid,${style}) ON CONFLICT(cycle_id) DO NOTHING`;await tx.outboxEvent.update({where:{id:job.id},data:{last_error_code:null}})})}catch{await db.outboxEvent.update({where:{id:job.id},data:{last_error_code:'SUMMARY_GENERATION_FAILED'}})}
 return 1;
}
