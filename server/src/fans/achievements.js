const safe=x=>{const n=BigInt(x);if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe achievement value');return Number(n)};
function badge(id,name,description,value,target){return {id,name,description,unlocked:value>=target,progress:Math.min(value,target),target}}
/** Derived, fan-private achievements; no scoring changes or reward grants. */
export function registerFanAchievements(app,{db,requireFan}){
 app.get('/api/me/achievements',requireFan,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');const id=req.fan.id;
  const out=await db.$transaction(async tx=>{
   // Score order is completed-cycle end, then match/cycle, innings and over; voids are ignored.
   const streakRows=await tx.$queryRaw`WITH ordered AS (
    SELECT p.points,SUM(CASE WHEN p.points=10 THEN 0 ELSE 1 END) OVER (ORDER BY c.ended_at,c.match_id,c.cycle_no,c.id,i.innings_no,o.over_no,p.id ROWS UNBOUNDED PRECEDING) AS grp
    FROM predictions p JOIN overs o ON o.id=p.over_id JOIN innings i ON i.id=o.innings_id JOIN match_cycles c ON c.id=i.cycle_id
    WHERE p.user_id=${id}::uuid AND p.status='SCORED' AND c.status='COMPLETED' AND c.ended_at IS NOT NULL
   ), streaks AS (SELECT grp,COUNT(*)::bigint AS value FROM ordered WHERE points=10 GROUP BY grp)
   SELECT COALESCE((SELECT MAX(value) FROM streaks),0)::bigint AS best,COALESCE((SELECT value FROM streaks WHERE grp=(SELECT MAX(grp) FROM ordered)),0)::bigint AS current`;
   // Finalized snapshots are authoritative for aggregate participation and match rank;
   // legacy cycles without finalization retain the existing derived standings.
   const totals=await tx.$queryRaw`WITH ranked AS (
    SELECT s.rank,s.scored_predictions,s.correct_predictions FROM cycle_leaderboard_snapshots s JOIN match_cycles c ON c.id=s.cycle_id WHERE s.user_id=${id}::uuid AND c.status='COMPLETED'
    UNION ALL SELECT l.rank,l.scored_predictions,l.correct_predictions FROM cycle_leaderboard l JOIN match_cycles c ON c.id=l.cycle_id WHERE l.user_id=${id}::uuid AND c.status='COMPLETED' AND NOT EXISTS (SELECT 1 FROM cycle_finalizations f WHERE f.cycle_id=c.id)
   ) SELECT COALESCE(SUM(scored_predictions),0)::bigint AS scored,COALESCE(SUM(correct_predictions),0)::bigint AS exact,COUNT(*)::bigint AS matches,COUNT(*) FILTER (WHERE rank=1)::bigint AS wins FROM ranked`;
   const currentStreak=safe(streakRows[0].current),bestStreak=safe(streakRows[0].best),scored=safe(totals[0].scored),exact=safe(totals[0].exact),matches=safe(totals[0].matches),wins=safe(totals[0].wins);
   return {scope:'COMPLETED_MATCHES',streak:{current:currentStreak,best:bestStreak},badges:[
    badge('first-strike','First Strike','Make your first exact prediction.',exact,1),
    badge('on-fire','On Fire','Make five exact predictions in a row.',bestStreak,5),
    badge('match-king','Match King','Finish a match ranked number one.',wins,1),
    badge('quick-thinker','Quick Thinker','Make 50 scored predictions.',scored,50),
    badge('cricket-expert','Cricket Expert','Make 500 exact predictions.',exact,500),
    badge('veteran-fan','Veteran Fan','Play in 100 scored matches.',matches,100)
   ]};
  },{isolationLevel:'RepeatableRead'});res.json(out);
 }catch(e){next(e)}});
}
