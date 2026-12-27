/** Wicket stands are team totals; batter pairs cannot be recovered from legacy deliveries. */
export function recordedWicketStands(deliveries, inningsEnded){
 const stands=[];let runs=0,legalBalls=0,deliveryCount=0;
 for(const b of deliveries){runs+=b.bat_runs+b.extra_runs;legalBalls+=b.legal?1:0;deliveryCount++;
  if(b.wicket_type!==null){stands.push({wicket:stands.length+1,runs,legalBalls,deliveries:deliveryCount,end:'WICKET'});runs=0;legalBalls=0;deliveryCount=0;}
 }
 if(deliveryCount)stands.push({wicket:stands.length+1,runs,legalBalls,deliveries:deliveryCount,end:inningsEnded?'INNINGS_END':'ONGOING'});
 return stands;
}
/** Name only pairs recorded for every delivery in a stand; never infer legacy partners. */
export function recordedBatterPartnerships(deliveries,inningsEnded,names){
 const stands=[];let rows=[];const flush=end=>{if(!rows.length)return;const pairs=rows.map(b=>b.batter_id&&b.non_striker_id&&b.batter_id!==b.non_striker_id?[b.batter_id,b.non_striker_id].sort():null),first=pairs[0],known=first&&pairs.every(p=>p&&p[0]===first[0]&&p[1]===first[1])&&first.every(id=>names[id]);stands.push({wicket:stands.length+1,runs:rows.reduce((n,b)=>n+b.bat_runs+b.extra_runs,0),legalBalls:rows.filter(b=>b.legal).length,end,batters:known?first.map(id=>names[id]):null});rows=[]};
 for(const b of deliveries){rows.push(b);if(b.wicket_type!==null)flush('WICKET')}flush(inningsEnded?'INNINGS_END':'ONGOING');return stands;
}
/** Additive public analytics: summaries are calculated from stored deliveries only. */
export function registerAnalyticsRoutes(app,{db,fail}){
 app.get('/api/matches/:id/analytics',async(req,res,next)=>{try{
  const raw=req.query.cycle;
  if(raw!==undefined&&(typeof raw!=='string'||!/^[1-9]\d{0,9}$/.test(raw)||Number(raw)>2147483647))return fail(res,400,'INVALID_CYCLE','Provide a valid match number.');
  const out=await db.$transaction(async tx=>{
   const match=await tx.match.findUnique({where:{id:req.params.id},select:{last_seq:true}});if(!match)return null;
   if(match.last_seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer');
   const cycle=await tx.matchCycle.findFirst({where:{match_id:req.params.id,...(raw?{cycle_no:Number(raw),status:'COMPLETED'}:{})},orderBy:{cycle_no:'desc'},select:{id:true,cycle_no:true,status:true}});
   if(!cycle)return raw?null:{matchId:req.params.id,seq:Number(match.last_seq),cycle:null,innings:[]};
   const innings=await tx.innings.findMany({where:{cycle_id:cycle.id},orderBy:{innings_no:'asc'},select:{id:true,innings_no:true,ended_at:true,batting_team_id:true,rel_batting_team_id:{select:{name:true,short_name:true}}}});
   const snapshots=await tx.matchCycleTeam.findMany({where:{cycle_id:cycle.id},select:{team_id:true,team_name_snapshot:true,short_name_snapshot:true}});
   const rows=await tx.$queryRaw`SELECT i.id AS innings_id,o.over_no,SUM(b.bat_runs+b.extra_runs)::int AS runs,COUNT(*)::int AS deliveries,COUNT(*) FILTER (WHERE b.legal)::int AS legal_balls,COUNT(*) FILTER (WHERE b.wicket_type IS NOT NULL)::int AS wickets FROM innings i JOIN overs o ON o.innings_id=i.id JOIN balls b ON b.over_id=o.id WHERE i.cycle_id=${cycle.id}::uuid GROUP BY i.id,o.over_no ORDER BY i.id,o.over_no`;
   const deliveries=await tx.$queryRaw`SELECT b.innings_id,b.batter_id,b.non_striker_id,b.bat_runs,b.extra_runs,b.legal,b.wicket_type FROM balls b JOIN innings i ON i.id=b.innings_id WHERE i.cycle_id=${cycle.id}::uuid ORDER BY b.innings_id,b.seq`;
   const ids=[...new Set(deliveries.flatMap(b=>[b.batter_id,b.non_striker_id]).filter(Boolean))];
   const [players,lineup]=await Promise.all([tx.player.findMany({where:{id:{in:ids}},select:{id:true,name:true}}),tx.matchLineup.findMany({where:{cycle_id:cycle.id,player_id:{in:ids}},select:{player_id:true,player_name_snapshot:true}})]);
   const names=Object.fromEntries(players.map(p=>{const saved=lineup.find(l=>l.player_id===p.id);return [p.id,{id:p.id,name:saved?.player_name_snapshot??p.name,nameSource:saved?'SNAPSHOT':'CURRENT_PLAYER_RECORD'}]}));
   return {matchId:req.params.id,seq:Number(match.last_seq),cycle:{number:cycle.cycle_no,status:cycle.status},innings:innings.map(i=>{const snap=snapshots.find(s=>s.team_id===i.batting_team_id);let total=0;return {inningsNo:i.innings_no,team:{id:i.batting_team_id,name:snap?.team_name_snapshot??i.rel_batting_team_id.name,shortName:snap?.short_name_snapshot??i.rel_batting_team_id.short_name},wicketStands:recordedWicketStands(deliveries.filter(b=>b.innings_id===i.id),!!i.ended_at),batterPartnerships:recordedBatterPartnerships(deliveries.filter(b=>b.innings_id===i.id),!!i.ended_at,names),overs:rows.filter(r=>r.innings_id===i.id).map(r=>{total+=r.runs;return {over:r.over_no,runs:r.runs,cumulativeRuns:total,legalBalls:r.legal_balls,deliveries:r.deliveries,wickets:r.wickets,partial:r.legal_balls<6}})}})};
  },{isolationLevel:'RepeatableRead'});
  if(!out)return fail(res,404,'MATCH_NOT_FOUND',raw?'Completed match not found.':'Match not found.');res.set('Cache-Control','no-store');res.json(out);
 }catch(e){next(e)}});
}
