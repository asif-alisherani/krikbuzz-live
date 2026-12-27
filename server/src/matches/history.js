import {factualCommentary} from '../ai/factual-commentary.js';
import {summaryText} from '../ai/match-summary.js';
import {buildInningsSummary} from './innings-summary.js';
import {getScorecard} from './scorecard.js';
const BUCKET={LOW:'0-5',MID:'6-10',HIGH:'11+'};
const validNumber=s=>typeof s==='string'&&/^[1-9]\d{0,9}$/.test(s)&&Number(s)<=2147483647;
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const day=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||+s.slice(0,4)<1000||+s.slice(0,4)>9998)return null;const d=new Date(`${s}T00:00:00.000Z`);return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s?d:null};
const safe=n=>{const x=BigInt(n);if(x>BigInt(Number.MAX_SAFE_INTEGER)||x<0n)throw Error('Unsafe integer');return Number(x)};
/** Additive read-only archive routes. Existing live contracts remain untouched. */
export function registerHistoryRoutes(app,{db,requireFan,fail,aiEnabledSafe=async()=>true}){
 const cycleFor=async(req)=>validNumber(req.params.cycle)?db.matchCycle.findFirst({where:{match_id:req.params.id,cycle_no:Number(req.params.cycle),status:'COMPLETED'}}):null;
 app.get('/api/matches/:id/history',async(req,res,next)=>{try{
  const limitRaw=req.query.limit??'20',cursor=req.query.cursor,result=req.query.result??'ALL',number=req.query.number,team=req.query.team,from=req.query.from,to=req.query.to;
  if(typeof limitRaw!=='string'||!/^\d{1,2}$/.test(limitRaw)||+limitRaw<1||+limitRaw>50||cursor!==undefined&&!validNumber(cursor))return fail(res,400,'INVALID_CURSOR','Provide a valid cursor and a limit from 1 to 50.');
  if(!['ALL','TIE','DECIDED'].includes(result)||number!==undefined&&(!validNumber(number)||cursor!==undefined&&number!==cursor))return fail(res,400,'INVALID_FILTER','Choose a valid result and match number.');
  const fromDate=from===undefined?null:day(from),toDate=to===undefined?null:day(to);if(team!==undefined&&!uuid(team)||from!==undefined&&!fromDate||to!==undefined&&!toDate||fromDate&&toDate&&fromDate>toDate)return fail(res,400,'INVALID_FILTER','Provide a valid team and UTC date range.');
  const filters={match_id:req.params.id,status:'COMPLETED',ended_at:{not:null,...(fromDate?{gte:fromDate}:{}),...(toDate?{lt:new Date(toDate.getTime()+86400000)}:{})},...(result==='TIE'?{result_type:'TIE'}:result==='DECIDED'?{result_type:{in:['TEAM_A_WIN','TEAM_B_WIN']}}:{}),...(number?{cycle_no:Number(number)}:{}),...(team?{refs_innings_cycle_id:{some:{batting_team_id:team}}}:{})};
  if(!await db.match.findUnique({where:{id:req.params.id},select:{id:true}}))return fail(res,404,'MATCH_NOT_FOUND','Match not found.');
  let cursorId;if(cursor!==undefined){const c=await db.matchCycle.findFirst({where:{...filters,cycle_no:Number(cursor)},select:{id:true}});if(!c)return fail(res,400,'INVALID_CURSOR','History cursor not found.');cursorId=c.id}
  const cycles=await db.matchCycle.findMany({where:filters,orderBy:[{ended_at:'desc'},{cycle_no:'desc'}],take:+limitRaw+1,...(cursorId?{cursor:{id:cursorId},skip:1}:{}),include:{refs_innings_cycle_id:{orderBy:{innings_no:'asc'},include:{rel_batting_team_id:{select:{id:true,name:true,short_name:true,logo_url:true}}}}}});
  const snapshots=await db.matchCycleTeam.findMany({where:{cycle_id:{in:cycles.map(c=>c.id)}}});const snapshotMap=new Map(snapshots.map(s=>[`${s.cycle_id}:${s.team_id}`,s]));
  const hasMore=cycles.length>+limitRaw,items=cycles.slice(0,+limitRaw).map(c=>({matchNumber:c.cycle_no,status:c.status,rotationMode:c.rotation_mode,startedAt:c.started_at,completedAt:c.ended_at,result:c.result_type,resultText:c.result_text,winnerTeamId:c.winner_team_id,oversLimit:c.overs_limit,innings:c.refs_innings_cycle_id.map(i=>({inningsNo:i.innings_no,team:(()=>{const s=snapshotMap.get(`${c.id}:${i.batting_team_id}`);return s?{id:s.team_id,name:s.team_name_snapshot,short_name:s.short_name_snapshot,logo_url:s.logo_url_snapshot}:i.rel_batting_team_id})(),runs:i.runs,wickets:i.wickets,overs:`${Math.floor(i.legal_balls/6)}.${i.legal_balls%6}`}))}));
  res.json({matches:items,nextCursor:hasMore?String(items.at(-1).matchNumber):null});
 }catch(e){next(e)}});
 app.get('/api/matches/:id/history/teams',async(req,res,next)=>{try{
  if(!await db.match.findUnique({where:{id:req.params.id},select:{id:true}}))return fail(res,404,'MATCH_NOT_FOUND','Match not found.');
  const rows=await db.$queryRaw`SELECT DISTINCT ON (i.batting_team_id) i.batting_team_id AS id,COALESCE(s.team_name_snapshot,t.name) AS name,COALESCE(s.short_name_snapshot,t.short_name) AS short_name FROM innings i JOIN match_cycles c ON c.id=i.cycle_id JOIN teams t ON t.id=i.batting_team_id LEFT JOIN match_cycle_teams s ON s.cycle_id=c.id AND s.team_id=i.batting_team_id WHERE c.match_id=${req.params.id} AND c.status='COMPLETED' ORDER BY i.batting_team_id,c.cycle_no DESC LIMIT 201`;
  const teams=rows.slice(0,200).sort((a,b)=>a.name.localeCompare(b.name));res.json({teams:teams.map(t=>({id:t.id,name:t.name,shortName:t.short_name})),truncated:rows.length>200});
 }catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/summary',async(req,res,next)=>{try{
  if(!validNumber(req.params.cycle))return fail(res,400,'INVALID_CYCLE','Invalid match number.');
  if(req.query.lang!==undefined&&!['en','hi'].includes(req.query.lang))return fail(res,400,'INVALID_LANGUAGE','Choose English or Hindi.');
  const summaryEnabled=await aiEnabledSafe('summary');
  const result=await db.$transaction(async tx=>{
   const cycle=await tx.matchCycle.findFirst({where:{match_id:req.params.id,cycle_no:Number(req.params.cycle),status:'COMPLETED'},select:{id:true,cycle_no:true,status:true,result_text:true,result_type:true,winner_team_id:true}});if(!cycle)return null;
   const [innings,snapshots,styles,job]=await Promise.all([
    tx.innings.findMany({where:{cycle_id:cycle.id},orderBy:{innings_no:'asc'},select:{innings_no:true,status:true,runs:true,wickets:true,legal_balls:true,batting_team_id:true,rel_batting_team_id:{select:{name:true}}}}),
    tx.matchCycleTeam.findMany({where:{cycle_id:cycle.id},select:{team_id:true,team_name_snapshot:true}}),
    tx.$queryRaw`SELECT style FROM match_summary_styles WHERE cycle_id=${cycle.id}::uuid`,
    tx.outboxEvent.findUnique({where:{idempotency_key:`match-summary:${cycle.id}`},select:{created_at:true,dispatched_at:true,last_error_code:true}})
   ]);
   if(innings.length!==2||innings[0].innings_no!==1||innings[1].innings_no!==2||innings.some(i=>i.status!=='COMPLETED'))return {cycle:cycle.cycle_no,available:false,reason:'The recorded score or result is incomplete.'};
   const card={cycle:{status:cycle.status,resultText:cycle.result_text,result:cycle.result_type,winnerTeamId:cycle.winner_team_id},innings:innings.map(i=>({battingTeam:{id:i.batting_team_id,name:snapshots.find(s=>s.team_id===i.batting_team_id)?.team_name_snapshot??i.rel_batting_team_id.name},runs:i.runs,wickets:i.wickets,legalBalls:i.legal_balls}))};
   const text=summaryText(card,styles[0]?.style||'SCORES_FIRST',req.query.lang||'en');if(!text)return {cycle:cycle.cycle_no,available:false,reason:'The recorded score or result is incomplete.'};
   const age=job?Date.now()-job.created_at.getTime():Infinity,aiPending=summaryEnabled&&!styles.length&&!!job&&age<120000&&(!job.dispatched_at||job.last_error_code==='SUMMARY_IN_PROGRESS');
   return {cycle:cycle.cycle_no,available:true,text,source:styles.length?'AI_ASSISTED':'FACTUAL',aiPending};
  },{isolationLevel:'RepeatableRead'});
  res.set('Cache-Control','no-store');if(!result)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');res.json(result);
 }catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/scorecard',async(req,res,next)=>{try{if(!validNumber(req.params.cycle))return fail(res,400,'INVALID_CYCLE','Invalid match number.');const scorecard=await getScorecard(db,req.params.id,Number(req.params.cycle));if(!scorecard)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');res.json(scorecard)}catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/leaderboard',async(req,res,next)=>{try{const cycle=await cycleFor(req);if(!cycle)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');const rows=await db.$queryRaw`SELECT rank,user_id,display_name,total_points,correct_predictions,scored_predictions FROM cycle_leaderboard_snapshots WHERE cycle_id=${cycle.id}::uuid UNION ALL SELECT l.rank,l.user_id,u.display_name,l.total_points,l.correct_predictions,l.scored_predictions FROM cycle_leaderboard l JOIN users u ON u.id=l.user_id WHERE l.cycle_id=${cycle.id}::uuid AND NOT EXISTS (SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=${cycle.id}::uuid) ORDER BY rank`;res.json({cycle:cycle.cycle_no,leaderboard:rows.map(r=>({rank:safe(r.rank),user:{id:r.user_id,name:r.display_name},points:safe(r.total_points),correctPredictions:safe(r.correct_predictions),scoredPredictions:safe(r.scored_predictions)}))})}catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/commentary',async(req,res,next)=>{try{const commentaryEnabled=await aiEnabledSafe('commentary');const cycle=await cycleFor(req);if(!cycle)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');const before=req.query.before;if(before!==undefined&&(typeof before!=='string'||!/^\d+$/.test(before)||!Number.isSafeInteger(Number(before))||+before<1))return fail(res,400,'INVALID_CURSOR','Invalid ball cursor.');const rows=await db.ball.findMany({where:{innings_id:{in:(await db.innings.findMany({where:{cycle_id:cycle.id},select:{id:true}})).map(i=>i.id)},...(before?{seq:{lt:BigInt(before)}}:{})},orderBy:{seq:'desc'},take:51,include:{rel_over_id:{select:{over_no:true}},rel_innings_id:{select:{innings_no:true}},refs_commentary_ball_id:{select:{text:true,source:true,status:true}}}});const items=rows.slice(0,50).map(b=>({seq:safe(b.seq),inningsNo:b.rel_innings_id.innings_no,over:b.rel_over_id.over_no,ball:b.ball_in_over,legal:b.legal,batRuns:b.bat_runs,extras:b.extra_runs,wicket:!!b.wicket_type,text:!commentaryEnabled&&b.refs_commentary_ball_id?.source==='AI'?factualCommentary(b):b.refs_commentary_ball_id?.text??null,source:!commentaryEnabled&&b.refs_commentary_ball_id?.source==='AI'?'FALLBACK':b.refs_commentary_ball_id?.source??null,status:b.refs_commentary_ball_id?.status??'PENDING'}));res.json({commentary:items,nextCursor:rows.length>50?String(items.at(-1).seq):null})}catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/highlights',async(req,res,next)=>{try{
  const cycle=await cycleFor(req);if(!cycle)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');const before=req.query.before;
  if(before!==undefined&&(typeof before!=='string'||!/^\d+$/.test(before)||!Number.isSafeInteger(Number(before))||+before<1))return fail(res,400,'INVALID_CURSOR','Invalid ball cursor.');
  const rows=await db.ball.findMany({where:{match_id:req.params.id,rel_innings_id:{cycle_id:cycle.id},OR:[{wicket_type:{not:null}},{bat_runs:{in:[4,6]}}],...(before?{seq:{lt:BigInt(before)}}:{})},orderBy:{seq:'desc'},take:51,include:{rel_over_id:{select:{over_no:true}},rel_innings_id:{select:{innings_no:true}},rel_batter_id:{select:{id:true,name:true}},rel_bowler_id:{select:{id:true,name:true}}}});
  const page=rows.slice(0,50),players=await db.matchLineup.findMany({where:{cycle_id:cycle.id,player_id:{in:[...new Set(page.flatMap(b=>[b.batter_id,b.bowler_id]))]}},select:{player_id:true,player_name_snapshot:true}}),names=new Map(players.map(p=>[p.player_id,p.player_name_snapshot]));
  res.json({highlights:page.map(b=>({seq:safe(b.seq),inningsNo:b.rel_innings_id.innings_no,over:b.rel_over_id.over_no,ball:b.ball_in_over,legal:b.legal,type:b.wicket_type?'WICKET':b.bat_runs===6?'SIX':'FOUR',batRuns:b.bat_runs,extras:b.extra_runs,extraType:b.extra_type,wicketType:b.wicket_type,batter:names.get(b.batter_id)||b.rel_batter_id.name,bowler:names.get(b.bowler_id)||b.rel_bowler_id.name,score:b.score_after})),nextCursor:rows.length>50?String(page.at(-1).seq):null});
 }catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/innings-summary',async(req,res,next)=>{try{
  if(!validNumber(req.params.cycle))return fail(res,400,'INVALID_CYCLE','Invalid match number.');
  const wanted=req.query.innings;
  if(wanted!==undefined&&!['1','2'].includes(wanted))return fail(res,400,'INVALID_INNINGS','Choose innings 1 or 2.');
  const result=await db.$transaction(async tx=>{
   const cycle=await tx.matchCycle.findFirst({where:{match_id:req.params.id,cycle_no:Number(req.params.cycle)},select:{id:true,cycle_no:true,status:true}});if(!cycle)return null;
   const inningsRows=await tx.innings.findMany({where:{cycle_id:cycle.id,...(wanted?{innings_no:Number(wanted)}:{})},orderBy:{innings_no:'asc'},select:{id:true,innings_no:true,status:true,runs:true,wickets:true,legal_balls:true,batting_team_id:true,rel_batting_team_id:{select:{id:true,name:true}}}});
   const snapshots=await tx.matchCycleTeam.findMany({where:{cycle_id:cycle.id},select:{team_id:true,team_name_snapshot:true}});
   const snapName=new Map(snapshots.map(s=>[s.team_id,s.team_name_snapshot]));
   const summaries=[];
   for(const inn of inningsRows){
    if(inn.status!=='COMPLETED')continue;
    const teamName=snapName.get(inn.batting_team_id)||inn.rel_batting_team_id.name;
    const [topGroups,bestOver,bowlerRows,fours,sixes]=await Promise.all([
     tx.ball.groupBy({by:['batter_id'],where:{innings_id:inn.id},_sum:{bat_runs:true},orderBy:[{_sum:{bat_runs:'desc'}},{batter_id:'asc'}],take:1}),
     tx.over.findFirst({where:{innings_id:inn.id,status:'COMPLETE'},orderBy:[{runs:'desc'},{over_no:'asc'}],select:{over_no:true,runs:true}}),
     tx.$queryRaw`SELECT bowler_id,COUNT(*)::int AS wickets FROM balls WHERE innings_id=${inn.id}::uuid AND wicket_type IS NOT NULL GROUP BY bowler_id ORDER BY wickets DESC,bowler_id ASC LIMIT 1`,
     tx.ball.count({where:{innings_id:inn.id,bat_runs:4}}),
     tx.ball.count({where:{innings_id:inn.id,bat_runs:6}})
    ]);
    let topScorer=null;
    if(topGroups.length){const g=topGroups[0],player=await tx.player.findUnique({where:{id:g.batter_id},select:{name:true}});const balls=await tx.ball.count({where:{innings_id:inn.id,batter_id:g.batter_id,OR:[{legal:true},{extra_type:'NO_BALL'}]}});if(player)topScorer={name:player.name,runs:g._sum.bat_runs??0,balls};}
    let topBowler=null;
    if(bowlerRows.length){const g=bowlerRows[0],player=await tx.player.findUnique({where:{id:g.bowler_id},select:{name:true}});if(player)topBowler={name:player.name,wickets:Number(g.wickets)};}
    const built=buildInningsSummary({teamName,runs:inn.runs,wickets:inn.wickets,legalBalls:inn.legal_balls,topScorer,bestOver:bestOver?{overNo:bestOver.over_no,runs:bestOver.runs}:null,topBowler,boundaries:{fours,sixes,total:fours+sixes}});
    let storedSummary=null;
    try{storedSummary=tx.inningsSummary?await tx.inningsSummary.findUnique({where:{innings_id:inn.id}}):null}catch{storedSummary=null}
    if(storedSummary?.status==='READY'&&typeof storedSummary.summary_text==='string'&&storedSummary.summary_text){
     summaries.push({inningsNo:inn.innings_no,team:{id:inn.batting_team_id,name:teamName},score:{runs:inn.runs,wickets:inn.wickets,overs:built?.overs??`${Math.floor(inn.legal_balls/6)}.${inn.legal_balls%6}`},headline:storedSummary.headline??null,summary:storedSummary.summary_text,highlights:Array.isArray(storedSummary.highlights)?storedSummary.highlights:[],source:storedSummary.source==='AI'?'AI':'RECORDED_BALLS'});
    }else if(built)summaries.push({inningsNo:inn.innings_no,team:{id:inn.batting_team_id,name:teamName},score:{runs:inn.runs,wickets:inn.wickets,overs:built.overs},headline:`${teamName} ${inn.runs}/${inn.wickets}`,summary:built.summary,highlights:built.highlights,source:'RECORDED_BALLS'});
   }
   return {cycle:cycle.cycle_no,cycleStatus:cycle.status,summaries};
  },{isolationLevel:'RepeatableRead'});
  res.set('Cache-Control','no-store');
  if(!result)return fail(res,404,'MATCH_NOT_FOUND','Match cycle not found.');
  res.json(result);
 }catch(e){next(e)}});
 app.get('/api/matches/:id/history/:cycle/my-predictions',requireFan,async(req,res,next)=>{try{const cycle=await cycleFor(req);if(!cycle)return fail(res,404,'MATCH_NOT_FOUND','Completed match not found.');const rows=await db.prediction.findMany({where:{user_id:req.fan.id,rel_over_id:{rel_innings_id:{cycle_id:cycle.id}}},include:{rel_over_id:{include:{rel_innings_id:{select:{innings_no:true}}}}},orderBy:{created_at:'asc'}});res.json({predictions:rows.map(p=>({id:p.id,inningsNo:p.rel_over_id.rel_innings_id.innings_no,over:p.rel_over_id.over_no,bucket:BUCKET[p.bucket],status:p.status,points:p.points,actualRuns:p.rel_over_id.status==='COMPLETE'?p.rel_over_id.runs:null,actualBucket:p.rel_over_id.actual_bucket?BUCKET[p.rel_over_id.actual_bucket]:null}))})}catch(e){next(e)}});
}
