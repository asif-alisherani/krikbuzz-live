import {validPushEndpoint} from './validation.js';
// Expansion is atomic and event-scoped; only subscriptions existing at the event are eligible.
export async function expandPushEvent(db,{maxAgeSeconds=120,matchId=null,eventType=null}={}){
 return db.$transaction(async tx=>{
  const rows=await tx.$queryRaw`SELECT id,match_id,ball_seq,created_at,event_type,payload FROM outbox_events WHERE event_type IN ('PUSH_WICKET_REQUESTED','PUSH_RESULT_REQUESTED','PUSH_PREDICTION_REQUESTED') AND dispatched_at IS NULL AND (${matchId}::text IS NULL OR match_id=${matchId}) AND (${eventType}::text IS NULL OR event_type=${eventType}) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1`;
  if(!rows.length)return 0;const e=rows[0];
  // Validate against committed authoritative records, not event payload.
  const overId=typeof e.payload?.overId==='string'?e.payload.overId:'';
  const valid=e.event_type==='PUSH_WICKET_REQUESTED'?
   await tx.$queryRaw`SELECT id FROM balls WHERE match_id=${e.match_id} AND seq=${e.ball_seq} AND wicket_type IS NOT NULL`:
   e.event_type==='PUSH_RESULT_REQUESTED'?
   await tx.$queryRaw`SELECT f.cycle_id FROM cycle_finalizations f JOIN match_cycles c ON c.id=f.cycle_id WHERE f.match_id=${e.match_id} AND f.final_ball_seq=${e.ball_seq} AND c.status='COMPLETED'`:
   await tx.$queryRaw`SELECT o.id FROM matches m JOIN overs o ON o.id=m.prediction_over_id JOIN innings i ON i.id=o.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE m.id=${e.match_id} AND o.id::text=${overId} AND o.status='OPEN' AND c.status='LIVE'`;
  if(!valid.length){await tx.outboxEvent.update({where:{id:e.id},data:{dispatched_at:new Date(),last_error_code:e.event_type==='PUSH_WICKET_REQUESTED'?'INVALID_WICKET_EVENT':'INVALID_PUSH_EVENT'}});return 1}
  if(Date.now()-e.created_at.getTime()<=(e.event_type==='PUSH_PREDICTION_REQUESTED'?Math.min(maxAgeSeconds,30):maxAgeSeconds)*1000){
   await tx.$executeRaw`INSERT INTO push_deliveries(event_id,subscription_id)
    SELECT ${e.id}::uuid,s.id FROM push_subscriptions s JOIN users u ON u.id=s.user_id JOIN user_preferences p ON p.user_id=u.id
    WHERE u.is_active=true AND u.role='FAN' AND s.created_at<=${e.created_at}
      AND ((${e.event_type}='PUSH_WICKET_REQUESTED' AND p.wicket_notifications=true) OR (${e.event_type}='PUSH_RESULT_REQUESTED' AND p.result_push_enabled=true AND p.result_push_enabled_at<=${e.created_at}) OR (${e.event_type}='PUSH_PREDICTION_REQUESTED' AND p.prediction_push_enabled=true AND p.prediction_push_enabled_at<=${e.created_at} AND NOT EXISTS (SELECT 1 FROM predictions pr WHERE pr.over_id::text=${overId} AND pr.user_id=u.id)))
      AND (s.expiration_at IS NULL OR s.expiration_at>clock_timestamp()) ON CONFLICT(event_id,subscription_id) DO NOTHING`;
  }
  await tx.outboxEvent.update({where:{id:e.id},data:{dispatched_at:new Date(),last_error_code:null}});return 1;
 });
}
/** Send one leased delivery. A provider acceptance is not proof of device display. */
export async function deliverPush(db,send,{maxAttempts=5,leaseSeconds=30,maxAgeSeconds=120,matchId=null}={}){
 const rows=await db.$queryRaw`WITH candidate AS (SELECT id FROM push_deliveries WHERE delivered_at IS NULL AND failed_at IS NULL AND available_at<=clock_timestamp() AND (claimed_until IS NULL OR claimed_until<=clock_timestamp()) AND (${matchId}::text IS NULL OR EXISTS (SELECT 1 FROM outbox_events o WHERE o.id=event_id AND o.match_id=${matchId})) ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
 UPDATE push_deliveries d SET claim_token=gen_random_uuid(),claimed_until=clock_timestamp()+make_interval(secs=>${leaseSeconds}::double precision),attempts=attempts+1 FROM candidate c WHERE d.id=c.id RETURNING d.*`;
 if(!rows.length)return 0;const job=rows[0];
 try{
  const records=await db.$queryRaw`SELECT s.id,s.endpoint,s.p256dh,s.auth_secret,s.expiration_at,o.created_at,o.event_type,u.is_active,u.role,CASE WHEN o.event_type='PUSH_WICKET_REQUESTED' THEN p.wicket_notifications WHEN o.event_type='PUSH_RESULT_REQUESTED' THEN p.result_push_enabled AND p.result_push_enabled_at<=o.created_at WHEN o.event_type='PUSH_PREDICTION_REQUESTED' THEN p.prediction_push_enabled AND p.prediction_push_enabled_at<=o.created_at AND EXISTS (SELECT 1 FROM matches m JOIN overs ov ON ov.id=m.prediction_over_id JOIN innings i ON i.id=ov.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE m.id=o.match_id AND ov.id::text=o.payload->>'overId' AND ov.status='OPEN' AND c.status='LIVE' AND NOT EXISTS (SELECT 1 FROM predictions pr WHERE pr.over_id=ov.id AND pr.user_id=u.id)) ELSE false END AS consent_valid FROM push_subscriptions s JOIN users u ON u.id=s.user_id JOIN user_preferences p ON p.user_id=u.id JOIN outbox_events o ON o.id=${job.event_id}::uuid WHERE s.id=${job.subscription_id}::uuid`;
  const s=records[0];
  if(!s||!s.is_active||s.role!=='FAN'||!s.consent_valid||!validPushEndpoint(s.endpoint)||Date.now()-s.created_at.getTime()>(s.event_type==='PUSH_PREDICTION_REQUESTED'?Math.min(maxAgeSeconds,30):maxAgeSeconds)*1000||(s.expiration_at&&s.expiration_at<=new Date())){
   await db.$executeRaw`UPDATE push_deliveries SET failed_at=now(),last_error_code='CANCELLED_OR_STALE',claim_token=NULL,claimed_until=NULL WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid`;return 1;
  }
  // A durable per-device cooldown reduces alert floods; an attempted send consumes the slot.
  if(s.event_type==='PUSH_PREDICTION_REQUESTED'){
   const claimed=await db.$queryRaw`UPDATE push_subscriptions SET last_prediction_push_at=clock_timestamp() WHERE id=${s.id}::uuid AND (last_prediction_push_at IS NULL OR last_prediction_push_at<=clock_timestamp()-interval '60 seconds') RETURNING id`;
   if(!claimed.length){await db.$executeRaw`UPDATE push_deliveries SET failed_at=now(),last_error_code='PREDICTION_COOLDOWN',claim_token=NULL,claimed_until=NULL WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid`;return 1}
  }
  await send({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth_secret}},JSON.stringify({type:s.event_type,...(s.event_type==='PUSH_PREDICTION_REQUESTED'?{title:'Prediction open 🏏',body:'A prediction is open in the simulated match. Visit the app to make your pick.',url:'/'}:s.event_type==='PUSH_RESULT_REQUESTED'?{title:'Match complete 🏏',body:'A simulated match has finished. Open Krikbuzz Live for the result.',url:'/'}:{title:'Wicket! 🏏',body:'A wicket has fallen in the live demo match.',url:'/'})}),{ttl:s.event_type==='PUSH_PREDICTION_REQUESTED'?0:60});
  await db.$executeRaw`UPDATE push_deliveries SET delivered_at=now(),claim_token=NULL,claimed_until=NULL,last_error_code=NULL WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid`;
 }catch(error){
  const code=Number(error?.statusCode);if(code===404||code===410){await db.pushSubscription.deleteMany({where:{id:job.subscription_id}});return 1}
  const exhausted=job.attempts>=maxAttempts,delay=Math.min(60,2**Math.min(job.attempts,6));
  await db.$executeRaw`UPDATE push_deliveries SET claimed_until=NULL,claim_token=NULL,last_error_code='PUSH_SEND_FAILED',failed_at=CASE WHEN ${exhausted} THEN now() ELSE NULL END,available_at=now()+make_interval(secs=>${delay}::double precision) WHERE id=${job.id}::uuid AND claim_token=${job.claim_token}::uuid`;
 }
 return 1;
}
