const kinds=['CHEER','APPLAUSE','SURPRISE'];
const validCycle=x=>typeof x==='string'&&/^[1-9]\d{0,9}$/.test(x)&&Number(x)<=2147483647;
/** Aggregate only, one replaceable choice per fan and cycle. No names or free text. */
export function registerMatchReactions(app,{db,requireFan,authLimiter,reactionReadLimiter,fail}){
 const limit=(kind)=>async(req,res,next)=>{try{const r=await (kind==='write'?authLimiter:reactionReadLimiter)(`reactions-${kind}:${kind==='write'||kind==='personal'?req.fan.id:req.ip}`);if(!r.allowed){res.set('Retry-After',String(r.retryAfter));return fail(res,429,'RATE_LIMITED','Too many reaction requests. Try again later.')}next()}catch{return fail(res,503,'REACTIONS_UNAVAILABLE','Reactions are temporarily unavailable.')}};
 const cycleParam=(req,res,next)=>validCycle(req.query.cycle)?next():fail(res,400,'INVALID_CYCLE','Provide the current match number.');
 // Read the current cycle in the same database snapshot as its totals or personal choice.
 const current=async(tx,id)=>{const rows=await tx.$queryRaw`SELECT cy.id,cy.cycle_no,cy.status FROM matches m JOIN innings i ON i.id=m.current_innings_id JOIN match_cycles cy ON cy.id=i.cycle_id WHERE m.id=${id}`;return rows[0]||null};
 app.get('/api/matches/:id/reactions',limit('read'),cycleParam,async(req,res,next)=>{try{
  const result=await db.$transaction(async tx=>{const c=await current(tx,req.params.id);if(!c||c.cycle_no!==Number(req.query.cycle)||c.status!=='LIVE')return null;const rows=await tx.$queryRaw`SELECT reaction,COUNT(*)::int AS count FROM match_reactions WHERE cycle_id=${c.id}::uuid GROUP BY reaction`;return {cycle:c.cycle_no,counts:Object.fromEntries(kinds.map(k=>[k,rows.find(x=>x.reaction===k)?.count||0]))}}, {isolationLevel:'RepeatableRead'});
  res.set('Cache-Control','no-store');if(!result)return fail(res,409,'CYCLE_CHANGED','This match is no longer current.');res.json(result);
 }catch(e){next(e)}});
 app.get('/api/matches/:id/reactions/me',requireFan,limit('personal'),cycleParam,async(req,res,next)=>{try{
  const result=await db.$transaction(async tx=>{const c=await current(tx,req.params.id);if(!c||c.cycle_no!==Number(req.query.cycle)||c.status!=='LIVE')return null;const rows=await tx.$queryRaw`SELECT reaction FROM match_reactions WHERE cycle_id=${c.id}::uuid AND user_id=${req.fan.id}::uuid`;return {cycle:c.cycle_no,reaction:rows[0]?.reaction||null}}, {isolationLevel:'RepeatableRead'});
  res.set('Cache-Control','no-store');if(!result)return fail(res,409,'CYCLE_CHANGED','This match is no longer current.');res.json(result);
 }catch(e){next(e)}});
 app.put('/api/matches/:id/reactions',requireFan,limit('write'),async(req,res,next)=>{try{
  if(!req.body||Object.keys(req.body).sort().join(',')!=='cycle,reaction'||!Number.isInteger(req.body.cycle)||req.body.cycle<1||req.body.cycle>2147483647||!kinds.includes(req.body.reaction))return fail(res,400,'INVALID_INPUT','Provide the current match number and a supported reaction.');
  const result=await db.$transaction(async tx=>{
   // Same match lock as the simulator makes validation and write atomic with rotation.
   const m=await tx.$queryRaw`SELECT id FROM matches WHERE id=${req.params.id} FOR UPDATE`;if(!m.length)return 'changed';
   const users=await tx.$queryRaw`SELECT is_active,role FROM users WHERE id=${req.fan.id}::uuid FOR SHARE`;if(!users[0]?.is_active||users[0].role!=='FAN')return 'unauthorized';
   const c=await current(tx,req.params.id);if(!c||c.cycle_no!==req.body.cycle||c.status!=='LIVE')return 'changed';
   await tx.$executeRaw`INSERT INTO match_reactions(cycle_id,user_id,reaction) VALUES (${c.id}::uuid,${req.fan.id}::uuid,${req.body.reaction}) ON CONFLICT (cycle_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction,updated_at=now()`;return 'ok';
  });res.set('Cache-Control','no-store');if(result==='unauthorized')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');if(result==='changed')return fail(res,409,'CYCLE_CHANGED','This match is no longer current.');res.json({cycle:req.body.cycle,reaction:req.body.reaction});
 }catch(e){next(e)}});
 // Current-cycle removal uses the same lock order and checks as a reaction write.
 app.delete('/api/matches/:id/reactions',requireFan,limit('write'),cycleParam,async(req,res,next)=>{try{
  const result=await db.$transaction(async tx=>{
   const m=await tx.$queryRaw`SELECT id FROM matches WHERE id=${req.params.id} FOR UPDATE`;if(!m.length)return 'changed';
   const u=await tx.$queryRaw`SELECT is_active,role FROM users WHERE id=${req.fan.id}::uuid FOR SHARE`;if(!u[0]?.is_active||u[0].role!=='FAN')return 'unauthorized';
   const c=await current(tx,req.params.id);if(!c||c.cycle_no!==Number(req.query.cycle)||c.status!=='LIVE')return 'changed';
   await tx.$executeRaw`DELETE FROM match_reactions WHERE cycle_id=${c.id}::uuid AND user_id=${req.fan.id}::uuid`;return 'ok';
  });res.set('Cache-Control','no-store');if(result==='unauthorized')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');if(result==='changed')return fail(res,409,'CYCLE_CHANGED','This match is no longer current.');res.json({cycle:Number(req.query.cycle),reaction:null});
 }catch(e){next(e)}});
 // Serialize against writes via the fan row; deletes only the caller's records.
 app.delete('/api/me/reactions',requireFan,limit('write'),async(req,res,next)=>{try{
  const ok=await db.$transaction(async tx=>{const u=await tx.$queryRaw`SELECT is_active,role FROM users WHERE id=${req.fan.id}::uuid FOR UPDATE`;if(!u[0]?.is_active||u[0].role!=='FAN')return false;await tx.$executeRaw`DELETE FROM match_reactions WHERE user_id=${req.fan.id}::uuid`;return true});
  res.set('Cache-Control','no-store');if(!ok)return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');res.json({removed:true});
 }catch(e){next(e)}});

}
