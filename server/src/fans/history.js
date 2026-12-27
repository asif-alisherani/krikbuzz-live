import {Prisma} from '@prisma/client';
const BUCKET={LOW:'0-5',MID:'6-10',HIGH:'11+'};
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const safe=x=>{const n=BigInt(x);if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe fan statistic');return Number(n)};
/** Fan-only, derived from persisted completed cycles. No global or live leaderboard changes. */
export function registerFanHistory(app,{db,requireFan,fail}){
 app.get('/api/me/stats',requireFan,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');
  const rows=await db.$queryRaw`WITH ranked AS (
   SELECT s.rank,s.total_points,s.scored_predictions,s.correct_predictions FROM cycle_leaderboard_snapshots s JOIN match_cycles c ON c.id=s.cycle_id WHERE s.user_id=${req.fan.id}::uuid AND c.status='COMPLETED'
   UNION ALL
   SELECT l.rank,l.total_points,l.scored_predictions,l.correct_predictions FROM cycle_leaderboard l JOIN match_cycles c ON c.id=l.cycle_id WHERE l.user_id=${req.fan.id}::uuid AND c.status='COMPLETED' AND NOT EXISTS (SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=l.cycle_id)
  ) SELECT COALESCE(sum(scored_predictions),0)::bigint AS scored, COALESCE(sum(correct_predictions),0)::bigint AS exact, COALESCE(sum(total_points),0)::bigint AS points, count(*)::bigint AS matches, min(rank) AS best FROM ranked`;
  const voidRows=await db.$queryRaw`SELECT count(*)::bigint AS voided FROM predictions p JOIN overs o ON o.id=p.over_id JOIN innings i ON i.id=o.innings_id JOIN match_cycles c ON c.id=i.cycle_id WHERE p.user_id=${req.fan.id}::uuid AND c.status='COMPLETED' AND p.status='VOID'`;
  const x=rows[0],scored=safe(x.scored),exact=safe(x.exact);res.json({scope:'COMPLETED_MATCHES',scoredPredictions:scored,voidPredictions:safe(voidRows[0].voided),exactPredictions:exact,exactAccuracy:scored?Math.round(exact*10000/scored)/100:null,totalPoints:safe(x.points),matchesPlayed:safe(x.matches),bestMatchRank:x.best===null?null:safe(x.best)});
 }catch(e){next(e)}});
 app.get('/api/me/matches',requireFan,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');const limit=req.query.limit??'10',cursor=req.query.cursor;if(typeof limit!=='string'||!/^\d{1,2}$/.test(limit)||+limit<1||+limit>30||cursor!==undefined&&!uuid(cursor))return fail(res,400,'INVALID_CURSOR','Provide a valid match cursor and limit.');
  const rows=await db.$queryRaw`WITH ranked AS (
   SELECT s.cycle_id,s.user_id,s.rank,s.total_points,s.scored_predictions,s.correct_predictions FROM cycle_leaderboard_snapshots s JOIN match_cycles c ON c.id=s.cycle_id WHERE s.user_id=${req.fan.id}::uuid AND c.status='COMPLETED'
   UNION ALL SELECT l.cycle_id,l.user_id,l.rank,l.total_points,l.scored_predictions,l.correct_predictions FROM cycle_leaderboard l JOIN match_cycles c ON c.id=l.cycle_id WHERE l.user_id=${req.fan.id}::uuid AND c.status='COMPLETED' AND NOT EXISTS(SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=l.cycle_id)
  ),history AS (SELECT c.id,c.match_id,c.cycle_no,c.ended_at,c.result_type,c.result_text,r.rank,r.total_points,r.scored_predictions,r.correct_predictions FROM ranked r JOIN match_cycles c ON c.id=r.cycle_id WHERE c.ended_at IS NOT NULL),anchor AS (SELECT ended_at,id FROM history WHERE id=${cursor??'00000000-0000-4000-8000-000000000000'}::uuid)
  SELECT *,(${cursor??null}::text IS NULL OR EXISTS(SELECT 1 FROM anchor)) AS cursor_valid FROM history WHERE ${cursor??null}::text IS NULL OR (ended_at,id)<(SELECT ended_at,id FROM anchor) ORDER BY ended_at DESC,id DESC LIMIT ${Number(limit)+1}`;
  if(cursor&&!rows.length){const exists=await db.$queryRaw`SELECT 1 FROM match_cycles c WHERE c.id=${cursor}::uuid AND c.status='COMPLETED' AND (EXISTS(SELECT 1 FROM cycle_leaderboard_snapshots s WHERE s.cycle_id=c.id AND s.user_id=${req.fan.id}::uuid) OR (NOT EXISTS(SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=c.id) AND EXISTS(SELECT 1 FROM cycle_leaderboard l WHERE l.cycle_id=c.id AND l.user_id=${req.fan.id}::uuid)))`;if(!exists.length)return fail(res,400,'INVALID_CURSOR','Match cursor not found.')}
  const page=rows.slice(0,+limit);res.json({matches:page.map(x=>({id:x.id,matchId:x.match_id,matchNumber:x.cycle_no,completedAt:x.ended_at,result:x.result_type,resultText:x.result_text,rank:safe(x.rank),points:safe(x.total_points),scored:safe(x.scored_predictions),exact:safe(x.correct_predictions)})),nextCursor:rows.length>+limit?page.at(-1).id:null});
 }catch(e){next(e)}});
 app.get('/api/me/predictions',requireFan,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');const limit=req.query.limit??'20',cursor=req.query.cursor,status=req.query.status,matchNumber=req.query.matchNumber;
  if(typeof limit!=='string'||!/^\d{1,2}$/.test(limit)||+limit<1||+limit>50||cursor!==undefined&&!uuid(cursor))return fail(res,400,'INVALID_CURSOR','Provide a valid cursor and a limit from 1 to 50.');
  if(status!==undefined&&!['SCORED','VOID'].includes(status)||matchNumber!==undefined&&(typeof matchNumber!=='string'||!/^[1-9]\d{0,9}$/.test(matchNumber)||+matchNumber>2147483647))return fail(res,400,'INVALID_FILTER','Choose a valid status and match number.');
  const where={user_id:req.fan.id,...(status?{status}:{}),rel_over_id:{rel_innings_id:{rel_cycle_id:{status:'COMPLETED',...(matchNumber?{cycle_no:Number(matchNumber)}:{})}}}};
  if(cursor){const anchor=await db.prediction.findFirst({where:{...where,id:cursor},select:{created_at:true,id:true}});if(!anchor)return fail(res,400,'INVALID_CURSOR','Prediction cursor not found.');where.OR=[{created_at:{lt:anchor.created_at}},{created_at:anchor.created_at,id:{lt:anchor.id}}]}
  const rows=await db.prediction.findMany({where,orderBy:[{created_at:'desc'},{id:'desc'}],take:+limit+1,include:{rel_over_id:{include:{rel_innings_id:{include:{rel_cycle_id:{select:{id:true,match_id:true,cycle_no:true,result_type:true,result_text:true,ended_at:true}}}}}}}});
  const page=rows.slice(0,+limit),ids=[...new Set(page.map(p=>p.rel_over_id.rel_innings_id.rel_cycle_id.id))];let ranks=[];
  if(ids.length){const list=Prisma.join(ids.map(id=>Prisma.sql`${id}::uuid`));ranks=await db.$queryRaw`SELECT cycle_id,rank FROM cycle_leaderboard_snapshots WHERE user_id=${req.fan.id}::uuid AND cycle_id IN (${list}) UNION ALL SELECT l.cycle_id,l.rank FROM cycle_leaderboard l WHERE l.user_id=${req.fan.id}::uuid AND l.cycle_id IN (${list}) AND NOT EXISTS (SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=l.cycle_id)`}
  const rankMap=new Map(ranks.map(r=>[r.cycle_id,safe(r.rank)]));res.json({predictions:page.map(p=>{const over=p.rel_over_id,inning=over.rel_innings_id,c=inning.rel_cycle_id;return {id:p.id,matchId:c.match_id,matchNumber:c.cycle_no,completedAt:c.ended_at,result:c.result_type,resultText:c.result_text,matchRank:rankMap.get(c.id)??null,inningsNo:inning.innings_no,over:over.over_no,bucket:BUCKET[p.bucket],status:p.status,points:p.points,actualRuns:over.status==='COMPLETE'?over.runs:null,actualBucket:over.actual_bucket?BUCKET[over.actual_bucket]:null,createdAt:p.created_at}}),nextCursor:rows.length>+limit?page.at(-1).id:null});
 }catch(e){next(e)}});
}
