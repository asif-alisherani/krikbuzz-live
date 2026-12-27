const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const safe=x=>{const n=BigInt(x);if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe profile statistic');return Number(n)};
const team=t=>({id:t.id,name:t.name,shortName:t.short_name,city:t.city,description:t.description,active:t.is_active,fictional:t.is_fictional_pool});
const player=p=>({id:p.id,name:p.name,role:p.role,jerseyNumber:p.jersey_number,battingStyle:p.batting_style,bowlingStyle:p.bowling_style,active:p.is_active});
/** Read-only public profiles; completed-cycle statistics only. */
export function registerProfiles(app,{db,fail}){
 app.use('/api/profiles',(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
 app.get('/api/profiles/teams',async(req,res,next)=>{try{
  const limit=req.query.limit??'30',cursor=req.query.cursor;if(typeof limit!=='string'||!/^\d{1,2}$/.test(limit)||+limit<1||+limit>50||cursor!==undefined&&!uuid(cursor))return fail(res,400,'INVALID_CURSOR','Provide a valid cursor and limit from 1 to 50.');
  if(cursor&&!await db.team.findFirst({where:{id:cursor,is_active:true},select:{id:true}}))return fail(res,400,'INVALID_CURSOR','Team cursor not found.');
  const rows=await db.team.findMany({where:{is_active:true},orderBy:{id:'asc'},take:+limit+1,...(cursor?{cursor:{id:cursor},skip:1}:{})});const page=rows.slice(0,+limit);res.json({teams:page.map(team),nextCursor:rows.length>+limit?page.at(-1).id:null});
 }catch(e){next(e)}});
 app.get('/api/profiles/teams/:id',async(req,res,next)=>{try{
  if(!uuid(req.params.id))return fail(res,404,'NOT_FOUND','Team not found.');const id=req.params.id;
  const result=await db.$transaction(async tx=>{
   const t=await tx.team.findUnique({where:{id}});if(!t)return null;
   const roster=await tx.player.findMany({where:{team_id:id,is_active:true},orderBy:[{batting_order:'asc'},{id:'asc'}],take:101});
   const rows=await tx.$queryRaw`WITH appearances AS (SELECT DISTINCT c.id,c.result_type,c.winner_team_id FROM innings i JOIN match_cycles c ON c.id=i.cycle_id WHERE i.batting_team_id=${id}::uuid AND c.status='COMPLETED') SELECT COUNT(*)::bigint AS played,COUNT(*) FILTER (WHERE winner_team_id=${id}::uuid)::bigint AS won,COUNT(*) FILTER (WHERE result_type='TIE')::bigint AS tied,COUNT(*) FILTER (WHERE winner_team_id IS NOT NULL AND winner_team_id<>${id}::uuid)::bigint AS lost FROM appearances`;
   const x=rows[0];return {team:team(t),stats:{matches:safe(x.played),won:safe(x.won),lost:safe(x.lost),tied:safe(x.tied)},players:roster.slice(0,100).map(player),rosterTruncated:roster.length>100};
  },{isolationLevel:'RepeatableRead'});if(!result)return fail(res,404,'NOT_FOUND','Team not found.');res.json(result);
 }catch(e){next(e)}});
 app.get('/api/profiles/players/:id',async(req,res,next)=>{try{
  if(!uuid(req.params.id))return fail(res,404,'NOT_FOUND','Player not found.');const id=req.params.id;
  const result=await db.$transaction(async tx=>{
   const p=await tx.player.findUnique({where:{id},include:{rel_team_id:true}});if(!p)return null;
   const totals=await tx.$queryRaw`WITH appearances AS (
     SELECT l.cycle_id FROM match_lineups l JOIN match_cycles c ON c.id=l.cycle_id WHERE l.player_id=${id}::uuid AND c.status='COMPLETED'
     UNION SELECT i.cycle_id FROM player_innings_stats s JOIN innings i ON i.id=s.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE s.player_id=${id}::uuid AND c.status='COMPLETED'
    ), recorded AS (
     SELECT s.*,EXISTS(SELECT 1 FROM balls b WHERE b.innings_id=s.innings_id AND b.batter_id=s.player_id) AS faced_delivery FROM player_innings_stats s JOIN innings i ON i.id=s.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE s.player_id=${id}::uuid AND c.status='COMPLETED'
    ) SELECT (SELECT COUNT(*) FROM appearances)::bigint AS matches,COALESCE(SUM(runs),0)::bigint AS runs,COALESCE(SUM(balls_faced),0)::bigint AS faced,COALESCE(SUM(wickets),0)::bigint AS wickets,COALESCE(SUM(legal_balls_bowled),0)::bigint AS bowled,COALESCE(SUM(runs_conceded),0)::bigint AS conceded,MAX(runs) FILTER (WHERE faced_delivery) AS highest FROM recorded`;
   const recent=await tx.$queryRaw`WITH appearances AS (
     SELECT l.cycle_id FROM match_lineups l JOIN match_cycles c ON c.id=l.cycle_id WHERE l.player_id=${id}::uuid AND c.status='COMPLETED'
     UNION SELECT i.cycle_id FROM player_innings_stats s JOIN innings i ON i.id=s.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE s.player_id=${id}::uuid AND c.status='COMPLETED'
    ) SELECT c.id,c.match_id,c.cycle_no,c.ended_at,c.result_text,COALESCE(SUM(s.runs),0)::bigint AS runs,COALESCE(SUM(s.wickets),0)::bigint AS wickets FROM appearances a JOIN match_cycles c ON c.id=a.cycle_id LEFT JOIN innings i ON i.cycle_id=c.id LEFT JOIN player_innings_stats s ON s.innings_id=i.id AND s.player_id=${id}::uuid GROUP BY c.id ORDER BY c.ended_at DESC NULLS LAST,c.match_id,c.cycle_no DESC,c.id LIMIT 5`;
   const x=totals[0],runs=safe(x.runs),faced=safe(x.faced),bowled=safe(x.bowled),conceded=safe(x.conceded);return {player:player(p),currentTeam:team(p.rel_team_id),stats:{matches:safe(x.matches),runs,ballsFaced:faced,strikeRate:faced?Math.round(runs*10000/faced)/100:null,wickets:safe(x.wickets),ballsBowled:bowled,runsConceded:conceded,economy:bowled?Math.round(conceded*600/bowled)/100:null,highestRecorded:x.highest===null?null:Number(x.highest)},recent:recent.map(r=>({matchId:r.match_id,matchNumber:r.cycle_no,completedAt:r.ended_at,resultText:r.result_text,runs:safe(r.runs),wickets:safe(r.wickets)}))};
  },{isolationLevel:'RepeatableRead'});if(!result)return fail(res,404,'NOT_FOUND','Player not found.');res.json(result);
 }catch(e){next(e)}});
}
