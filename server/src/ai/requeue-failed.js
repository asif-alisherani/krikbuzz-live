/** Recover a bounded batch of previously exhausted commentary jobs, without touching successes. */
export async function requeueFailedCommentary(db,{matchId,limit=100,apply=false}={}){
 if(typeof matchId!=='string'||!matchId.trim()||matchId.length>128)throw Error('A valid matchId is required');
 if(!Number.isInteger(limit)||limit<1||limit>1000)throw Error('limit must be an integer between 1 and 1000');
 return db.$transaction(async tx=>{
  const rows=await tx.$queryRaw`
   SELECT o.id, c.ball_id FROM outbox_events o
   JOIN balls b ON b.match_id=o.match_id AND b.seq=o.ball_seq AND b.id::text=o.payload->>'ballId'
   JOIN commentary c ON c.ball_id=b.id
   WHERE o.match_id=${matchId} AND o.event_type='COMMENTARY_REQUESTED'
     AND o.dispatched_at IS NOT NULL AND o.last_error_code='AI_GENERATION_FAILED'
     AND c.ai_job_status='FAILED' AND c.source='FALLBACK'
   ORDER BY o.created_at,o.id LIMIT ${limit} FOR UPDATE OF o,c SKIP LOCKED`;
  if(apply&&rows.length){
   const ids=rows.map(r=>r.id),ballIds=rows.map(r=>r.ball_id);
   const events=await tx.outboxEvent.updateMany({where:{id:{in:ids}},data:{dispatched_at:null,claimed_until:null,claim_token:null,available_at:new Date(),last_error_code:null,attempts:0}});
   const commentaries=await tx.commentary.updateMany({where:{ball_id:{in:ballIds}},data:{ai_job_status:'PENDING',attempts:0,updated_at:new Date()}});
   if(events.count!==rows.length||commentaries.count!==rows.length)throw Error('Failed to requeue all locked jobs');
  }
  return {matchId,matched:rows.length,applied:apply};
 });
}
