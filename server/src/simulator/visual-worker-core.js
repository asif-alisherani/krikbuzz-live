import {simulateBallVisual} from './visual-model.js';
// A separate optional consumer owns visual creation; scoring never waits for it.
export async function processVisualEvent(db,{matchId=null}={}){
 const rows=await db.$queryRaw`WITH candidate AS (SELECT id FROM outbox_events WHERE event_type='VISUAL_REQUESTED' AND dispatched_at IS NULL AND available_at<=clock_timestamp() AND (claimed_until IS NULL OR claimed_until<=clock_timestamp()) AND (${matchId}::text IS NULL OR match_id=${matchId}) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE outbox_events o SET claim_token=gen_random_uuid(),claimed_until=clock_timestamp()+interval '30 seconds',attempts=attempts+1 FROM candidate c WHERE o.id=c.id RETURNING o.id,o.claim_token,o.match_id,o.ball_seq,o.payload,o.attempts`;
 if(!rows.length)return 0;const e=rows[0];
 try{await db.$transaction(async tx=>{
  const ball=await tx.ball.findUnique({where:{match_id_seq:{match_id:e.match_id,seq:e.ball_seq}},include:{rel_innings_id:{select:{cycle_id:true,bowling_team_id:true}}}});
  if(!ball||ball.id!==e.payload?.ballId)throw Error('Invalid visual job');
  const innings=ball.rel_innings_id;const saved=await tx.matchLineup.findMany({where:{cycle_id:innings.cycle_id,team_id:innings.bowling_team_id},orderBy:{batting_order:'asc'},select:{player_id:true}});
  const players=saved.length?saved.map(p=>p.player_id):(await tx.player.findMany({where:{team_id:innings.bowling_team_id},orderBy:{batting_order:'asc'},select:{id:true}})).map(p=>p.id);
  if(players.length!==11)throw Error('Visual fielding lineup unavailable');
  const visual=simulateBallVisual({matchId:e.match_id,seq:ball.seq,batRuns:ball.bat_runs,fielders:players});
  await tx.$executeRaw`INSERT INTO simulated_ball_visuals(ball_id,shot_x,shot_y,fielders) VALUES(${ball.id}::uuid,${visual.shot?.x??null},${visual.shot?.y??null},${JSON.stringify(visual.fielders)}::jsonb) ON CONFLICT(ball_id) DO NOTHING`;
  await tx.outboxEvent.updateMany({where:{id:e.id,claim_token:e.claim_token,dispatched_at:null},data:{dispatched_at:new Date(),claimed_until:null,claim_token:null,last_error_code:null}});
 },{timeout:5000})}catch{
  await db.outboxEvent.updateMany({where:{id:e.id,claim_token:e.claim_token,dispatched_at:null},data:{claimed_until:null,claim_token:null,last_error_code:'VISUAL_FAILED',...(e.attempts>=5?{dispatched_at:new Date()}:{available_at:new Date(Date.now()+Math.min(60000,1000*2**e.attempts))})}});
 }
 return 1;
}
