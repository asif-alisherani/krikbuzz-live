import {Prisma} from '@prisma/client';
const safe=x=>{const n=BigInt(x);if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe leaderboard value');return Number(n)};
function mondayUtc(now){const days=(now.getUTCDay()+6)%7;return new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-days))}
function decodeCursor(value,period,now){try{if(typeof value!=='string'||value.length>400||!/^[A-Za-z0-9_-]+$/.test(value))return null;const raw=Buffer.from(value,'base64url');if(raw.toString('base64url')!==value)return null;const x=JSON.parse(raw.toString('utf8'));if(!x||Object.keys(x).sort().join(',')!=='asOf,digest,period,rank'||x.period!==period||typeof x.asOf!=='string'||typeof x.digest!=='string'||!/^[a-f0-9]{32}$/.test(x.digest)||!Number.isSafeInteger(x.rank)||x.rank<1)return null;const t=new Date(x.asOf);if(!Number.isFinite(t.getTime())||t.toISOString()!==x.asOf||t>now)return null;return {asOf:t,rank:x.rank,digest:x.digest}}catch{return null}}
const encodeCursor=(period,asOf,rank,digest)=>Buffer.from(JSON.stringify({period,asOf:asOf.toISOString(),rank,digest})).toString('base64url');
/** Public fan leaderboards. Uses finalized cycle points, never changes prediction scoring. */
export function registerGlobalLeaderboards(app,{db,fail}){
 app.get('/api/leaderboards/:period',async(req,res,next)=>{try{
  const period=req.params.period,limit=req.query.limit??'20',cursor=req.query.cursor,now=new Date();
  if(!['weekly','lifetime'].includes(period))return fail(res,404,'NOT_FOUND','Leaderboard not found.');
  if(typeof limit!=='string'||!/^\d{1,2}$/.test(limit)||+limit<1||+limit>50)return fail(res,400,'INVALID_CURSOR','Limit must be from 1 to 50.');
  const decoded=cursor===undefined?{asOf:now,rank:0}:decodeCursor(cursor,period,now);if(!decoded)return fail(res,400,'INVALID_CURSOR','Invalid leaderboard cursor.');
  const asOf=decoded.asOf,start=period==='weekly'?mondayUtc(asOf):null;
  const datePredicate=start?Prisma.sql`AND c.ended_at >= ${start}`:Prisma.empty;
  const rows=await db.$queryRaw`WITH cycle_points AS (
    SELECT s.user_id,s.total_points,s.scored_predictions,s.correct_predictions FROM cycle_leaderboard_snapshots s JOIN match_cycles c ON c.id=s.cycle_id WHERE c.status='COMPLETED' AND c.ended_at IS NOT NULL AND c.ended_at<=${asOf} ${datePredicate}
    UNION ALL
    SELECT p.user_id,SUM(p.points)::bigint AS total_points,COUNT(*)::bigint AS scored_predictions,COUNT(*) FILTER (WHERE p.points=10)::bigint AS correct_predictions
    FROM match_cycles c JOIN innings i ON i.cycle_id=c.id JOIN overs o ON o.innings_id=i.id JOIN predictions p ON p.over_id=o.id
    WHERE c.status='COMPLETED' AND c.ended_at IS NOT NULL AND c.ended_at<=${asOf} ${datePredicate} AND p.status='SCORED' AND NOT EXISTS (SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=c.id)
    GROUP BY c.id,p.user_id
   ), totals AS (
    SELECT p.user_id,sum(p.total_points)::bigint AS points,sum(p.scored_predictions)::bigint AS scored_predictions,sum(p.correct_predictions)::bigint AS correct_predictions,count(*)::bigint AS matches FROM cycle_points p JOIN users u ON u.id=p.user_id WHERE u.role='FAN' AND u.is_active GROUP BY p.user_id
   ), ranked AS (
    SELECT t.*,row_number() OVER (ORDER BY t.points DESC,t.user_id ASC) AS rank FROM totals t
   ), named AS (SELECT r.*,u.display_name FROM ranked r JOIN users u ON u.id=r.user_id), fingerprint AS (
    SELECT md5(COALESCE(string_agg(json_build_array(rank,user_id,display_name,points,scored_predictions,correct_predictions,matches)::text, ',' ORDER BY rank),'')) AS digest FROM named
   ), page AS (SELECT * FROM named WHERE rank>${decoded.rank} ORDER BY rank LIMIT ${+limit+1})
   SELECT p.*,f.digest FROM fingerprint f LEFT JOIN page p ON true ORDER BY p.rank`;
  const digest=rows[0].digest;if(decoded.digest&&decoded.digest!==digest)return fail(res,409,'LEADERBOARD_CHANGED','Standings changed. Refresh to start again.');
  const actual=rows.filter(r=>r.rank!==null);
  const page=actual.slice(0,+limit);res.json({period,asOf:asOf.toISOString(),periodStart:start?.toISOString()??null,leaderboard:page.map(r=>({rank:safe(r.rank),user:{id:r.user_id,name:r.display_name},points:safe(r.points),scoredPredictions:safe(r.scored_predictions),correctPredictions:safe(r.correct_predictions),matches:safe(r.matches)})),nextCursor:actual.length>+limit?encodeCursor(period,asOf,safe(page.at(-1).rank),digest):null});
 }catch(e){next(e)}});
}
