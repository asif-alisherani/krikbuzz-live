const safe=x=>{const n=BigInt(x);if(n<0n||n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe progress value');return Number(n)};
/** Virtual, derived progression: no currency, redemption or changes to contest points. */
export function registerFanProgress(app,{db,requireFan,authLimiter,fail}){
 app.get('/api/me/progress',requireFan,async(req,res,next)=>{try{
  let limit;try{limit=await authLimiter(`fan-progress:${req.fan.id}`)}catch{return fail(res,503,'PROGRESS_UNAVAILABLE','Progress is temporarily unavailable.')}if(!limit.allowed){res.set('Retry-After',String(limit.retryAfter));return fail(res,429,'RATE_LIMITED','Too many progress requests.')}
  res.set('Cache-Control','no-store');const id=req.fan.id;
  const rows=await db.$queryRaw`WITH activity AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS day,1::bigint AS submitted,0::bigint AS exact FROM predictions WHERE user_id=${id}::uuid AND created_at<=transaction_timestamp()
    UNION ALL SELECT (settled_at AT TIME ZONE 'UTC')::date,0::bigint,1::bigint FROM predictions WHERE user_id=${id}::uuid AND status='SCORED' AND points=10 AND settled_at IS NOT NULL AND settled_at<=transaction_timestamp()
   ),days AS (SELECT day,SUM(submitted)::bigint AS submitted,SUM(exact)::bigint AS exact FROM activity GROUP BY day),scores AS (
    SELECT COUNT(*)::bigint AS scored,COALESCE(SUM(points),0)::bigint AS points FROM predictions WHERE user_id=${id}::uuid AND status='SCORED' AND settled_at IS NOT NULL AND settled_at<=transaction_timestamp()
   ) SELECT scores.scored,scores.points,COALESCE((SELECT SUM((CASE WHEN submitted>=3 THEN 25 ELSE 0 END)+(CASE WHEN exact>=1 THEN 25 ELSE 0 END)) FROM days),0)::bigint AS challenge_xp,
   COALESCE((SELECT submitted FROM days WHERE day=(transaction_timestamp() AT TIME ZONE 'UTC')::date),0)::bigint AS today_submitted,
   COALESCE((SELECT exact FROM days WHERE day=(transaction_timestamp() AT TIME ZONE 'UTC')::date),0)::bigint AS today_exact,
   to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD') AS utc_day FROM scores`;
  const row=rows[0],scored=safe(row.scored),points=safe(row.points),challengeXp=safe(row.challenge_xp);const xp=scored*10+points+challengeXp;if(!Number.isSafeInteger(xp))throw Error('Unsafe progress value');
  const submitted=safe(row.today_submitted),exact=safe(row.today_exact),level=Math.floor(xp/100)+1;
  res.json({xp,level,levelProgress:xp%100,nextLevelAt:level*100,scoredPredictions:scored,challengeXp,utcDay:row.utc_day,challenges:[{id:'three-predictions',title:'Make 3 predictions',progress:Math.min(submitted,3),target:3,rewardXp:25,completed:submitted>=3},{id:'one-exact',title:'Score an exact prediction',progress:Math.min(exact,1),target:1,rewardXp:25,completed:exact>=1}],note:'Virtual XP: 10 per scored prediction plus its points; each daily challenge adds 25 XP. Days reset at midnight UTC. XP is derived from recorded activity and can change if records are corrected.'});
 }catch(e){next(e)}});
}
