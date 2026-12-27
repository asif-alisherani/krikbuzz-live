// Only telemetry persisted when experimental visual simulation was enabled.
export function registerVisuals(app,{db,fail,reactionReadLimiter}){
 app.get('/api/matches/:id/visuals',async(req,res,next)=>{try{
  const limited=await reactionReadLimiter(`match-visuals:${req.ip}`);if(!limited.allowed){res.set('Retry-After',String(limited.retryAfter));return fail(res,429,'RATE_LIMITED','Too many requests.')}res.set('Cache-Control','no-store');
  const cycleParam=req.query.cycle;if(cycleParam!==undefined&&(typeof cycleParam!=='string'||!/^[1-9]\d{0,9}$/.test(cycleParam)||Number(cycleParam)>2147483647))return fail(res,400,'INVALID_CYCLE','Invalid match number.');
  const result=await db.$transaction(async tx=>{const cycle=await tx.matchCycle.findFirst({where:{match_id:req.params.id,...(cycleParam?{cycle_no:Number(cycleParam),status:'COMPLETED'}:{status:'LIVE'})},orderBy:{cycle_no:'desc'},select:{id:true,cycle_no:true}});if(!cycle)return null;
   const rows=await tx.$queryRaw`SELECT b.seq,b.innings_id,b.bat_runs,v.version,v.shot_x,v.shot_y,v.fielders FROM balls b JOIN innings i ON i.id=b.innings_id JOIN simulated_ball_visuals v ON v.ball_id=b.id WHERE i.cycle_id=${cycle.id}::uuid ORDER BY b.seq DESC LIMIT 1`;const row=rows[0];if(!row)return {cycle:cycle.cycle_no,available:false};
   const lineup=await tx.matchLineup.findMany({where:{cycle_id:cycle.id,player_id:{in:row.fielders.map(p=>p.playerId)}},select:{player_id:true,player_name_snapshot:true}});return {cycle:cycle.cycle_no,available:true,seq:Number(row.seq),inningsId:row.innings_id,batRuns:row.bat_runs,shot:row.shot_x===null?null:{x:row.shot_x,y:row.shot_y},fielders:row.fielders.map((p,i)=>({...p,name:lineup.find(x=>x.player_id===p.playerId)?.player_name_snapshot??`Fielder ${i+1}`})),version:row.version};
  },{isolationLevel:'RepeatableRead'});if(!result)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');res.json({...result,note:'Synthetic visual simulation, not real player tracking.'});
 }catch(e){next(e)}});
}
