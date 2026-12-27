const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT=50;
async function lockFan(tx,id,lock='UPDATE'){
 // Fixed SQL per lock mode; never interpolate request data as SQL syntax.
 const rows=lock==='SHARE'?await tx.$queryRaw`SELECT role,is_active FROM users WHERE id=${id}::uuid FOR SHARE`:await tx.$queryRaw`SELECT role,is_active FROM users WHERE id=${id}::uuid FOR UPDATE`;
 if(!rows[0]?.is_active||rows[0].role!=='FAN'){const e=Error('Fan account changed');e.code='FAN_CHANGED';throw e}
}
export function registerFanFavorites(app,{db,requireFan,authLimiter,fail}){
 app.use('/api/me/favorites',(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
 app.get('/api/me/favorites',requireFan,async(req,res,next)=>{try{
  const result=await db.$transaction(async tx=>{await lockFan(tx,req.fan.id,'SHARE');const [teams,players]=await Promise.all([
   tx.$queryRaw`SELECT t.id,t.name,t.short_name,t.is_active,f.created_at FROM fan_favorite_teams f JOIN teams t ON t.id=f.team_id WHERE f.user_id=${req.fan.id}::uuid ORDER BY f.created_at DESC,t.id`,
   tx.$queryRaw`SELECT p.id,p.name,p.role,p.is_active,t.name AS team_name,f.created_at FROM fan_favorite_players f JOIN players p ON p.id=f.player_id JOIN teams t ON t.id=p.team_id WHERE f.user_id=${req.fan.id}::uuid ORDER BY f.created_at DESC,p.id`
  ]);return {teams:teams.map(t=>({id:t.id,name:t.name,shortName:t.short_name,active:t.is_active,followedAt:t.created_at})),players:players.map(p=>({id:p.id,name:p.name,role:p.role,teamName:p.team_name,active:p.is_active,followedAt:p.created_at})),limitPerType:LIMIT,notificationsEnabledByFollowing:false}}, {isolationLevel:'ReadCommitted'});res.json(result);
 }catch(e){if(e.code==='FAN_CHANGED')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}});
 const rate=async(req,res,next)=>{try{const r=await authLimiter(`favorites:${req.fan.id}`);if(!r.allowed){res.set('Retry-After',String(r.retryAfter));return fail(res,429,'RATE_LIMITED','Too many follow changes. Try again later.')}next()}catch{return fail(res,503,'FAVORITES_UNAVAILABLE','Favorites are temporarily unavailable.')}};
 const valid=(req,res,next)=>{if(!['teams','players'].includes(req.params.kind)||!UUID.test(req.params.id))return fail(res,404,'NOT_FOUND','Team or player not found.');next()};
 app.put('/api/me/favorites/:kind/:id',requireFan,rate,valid,async(req,res,next)=>{try{
  const result=await db.$transaction(async tx=>{await lockFan(tx,req.fan.id);const isTeam=req.params.kind==='teams',target=req.params.id;
   const existing=isTeam?await tx.fanFavoriteTeam.findUnique({where:{user_id_team_id:{user_id:req.fan.id,team_id:target}}}):await tx.fanFavoritePlayer.findUnique({where:{user_id_player_id:{user_id:req.fan.id,player_id:target}}});if(existing)return 'ok';
   // Lock the target while validating activity so it cannot be deactivated mid-follow.
   const entity=isTeam?await tx.$queryRaw`SELECT is_active FROM teams WHERE id=${target}::uuid FOR SHARE`:await tx.$queryRaw`SELECT is_active FROM players WHERE id=${target}::uuid FOR SHARE`;
   if(!entity[0]?.is_active)return 'missing';const count=isTeam?await tx.fanFavoriteTeam.count({where:{user_id:req.fan.id}}):await tx.fanFavoritePlayer.count({where:{user_id:req.fan.id}});if(count>=LIMIT)return 'limit';
   if(isTeam)await tx.fanFavoriteTeam.create({data:{user_id:req.fan.id,team_id:target}});else await tx.fanFavoritePlayer.create({data:{user_id:req.fan.id,player_id:target}});return 'ok';
  });if(result==='missing')return fail(res,404,'NOT_FOUND','Active team or player not found.');if(result==='limit')return fail(res,409,'FAVORITES_LIMIT',`You can follow up to ${LIMIT} ${req.params.kind}.`);res.json({following:true});
 }catch(e){if(e.code==='FAN_CHANGED')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}});
 app.delete('/api/me/favorites/:kind/:id',requireFan,rate,valid,async(req,res,next)=>{try{
  await db.$transaction(async tx=>{await lockFan(tx,req.fan.id);if(req.params.kind==='teams')await tx.fanFavoriteTeam.deleteMany({where:{user_id:req.fan.id,team_id:req.params.id}});else await tx.fanFavoritePlayer.deleteMany({where:{user_id:req.fan.id,player_id:req.params.id}})});res.json({following:false});
 }catch(e){if(e.code==='FAN_CHANGED')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}});
}
