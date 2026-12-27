import {z} from 'zod';
import {resolveFixtureMode,setFixtureMode} from '../fixtures/fixture-mode.js';
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const reasonSchema=z.object({expectedVersion:z.string().refine(uuid),reason:z.string().trim().min(5).max(200).refine(s=>!/[\u0000-\u001f\u007f]/.test(s))}).strict();
const count=n=>{const x=BigInt(n);if(x<0n||x>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe operation count');return Number(x)};
export function registerAdminOperations(app,{db,requireAdmin,authLimiter,fail,aiConfigured=false}){
 const adminLimit=async(req,res,next)=>{try{const out=await authLimiter(`admin-action:${req.admin.id}`);if(!out.allowed){res.set('Retry-After',String(out.retryAfter));return fail(res,429,'RATE_LIMITED','Too many admin actions. Try again later.')}next()}catch{return fail(res,503,'ADMIN_UNAVAILABLE','Admin actions are temporarily unavailable.')}};
 app.get('/api/admin/overview',requireAdmin,async(_req,res,next)=>{try{
  res.set('Cache-Control','no-store');const [match,teams,queueGroups,latest]=await Promise.all([
   db.match.findUnique({where:{id:'demo'},select:{id:true,rel_current_innings_id:{select:{cycle_id:true,innings_no:true,rel_cycle_id:{select:{cycle_no:true,rotation_mode:true,started_at:true}}}}}}),
   db.team.findMany({orderBy:[{is_fictional_pool:'desc'},{name:'asc'},{id:'asc'}],take:101,select:{id:true,name:true,short_name:true,is_active:true,is_fictional_pool:true}}),
   db.outboxEvent.groupBy({by:['event_type'],where:{dispatched_at:null},_count:{_all:true},_min:{created_at:true},_max:{attempts:true}}),
   db.matchCycle.findMany({where:{match_id:'demo',status:'COMPLETED'},orderBy:{cycle_no:'desc'},take:5,select:{cycle_no:true,result_type:true,result_text:true,ended_at:true,rotation_mode:true}})
  ]);
  let fixture=null;if(match?.rel_current_innings_id){const i=match.rel_current_innings_id,[details,sides]=await Promise.all([db.matchFixtureDetail.findUnique({where:{cycle_id:i.cycle_id},select:{venue:true,pitch:true,toss_winner_id:true,toss_decision:true}}),db.matchCycleTeam.findMany({where:{cycle_id:i.cycle_id},orderBy:{side:'asc'},select:{team_id:true,team_name_snapshot:true,short_name_snapshot:true,bats_first:true}})]);fixture={matchId:match.id,cycle:i.rel_cycle_id.cycle_no,innings:i.innings_no,rotationMode:i.rel_cycle_id.rotation_mode,startedAt:i.rel_cycle_id.started_at,details,teams:sides}}
  const groups=await db.player.groupBy({by:['team_id','is_active'],where:{team_id:{in:teams.slice(0,100).map(t=>t.id)}},_count:{_all:true}});const counts=new Map();for(const g of groups){const t=counts.get(g.team_id)||{total:0,active:0};t.total+=g._count._all;if(g.is_active)t.active+=g._count._all;counts.set(g.team_id,t)}
  let databaseBytes=null;try{const rows=await db.$queryRaw`SELECT pg_database_size(current_database())::bigint AS size`;databaseBytes=count(rows[0].size)}catch(e){console.error('Database size unavailable:',e.code||'query failed')}
  const queues=queueGroups.map(q=>({eventType:q.event_type,pending:q._count._all,oldestAt:q._min.created_at,maxAttempts:q._max.attempts}));
  res.json({fixture,teams:teams.slice(0,100).map(t=>({id:t.id,name:t.name,shortName:t.short_name,fictional:t.is_fictional_pool,active:t.is_active,activePlayers:counts.get(t.id)?.active||0,playerCount:counts.get(t.id)?.total||0})),teamsTruncated:teams.length>100,queues,provider:{configured:!!aiConfigured,status:aiConfigured?'CONFIGURED_UNVERIFIED':'NOT_CONFIGURED'},databaseBytes,recentMatches:latest.map(c=>({number:c.cycle_no,result:c.result_type,resultText:c.result_text,endedAt:c.ended_at,rotationMode:c.rotation_mode}))});
 }catch(e){next(e)}});
 app.get('/api/admin/fixtures/mode',requireAdmin,async(_req,res,next)=>{try{
  res.set('Cache-Control','no-store');
  const envFictional=(process.env.FICTIONAL_FIXTURES_ENABLED||'false')==='true';
  let priorFictional=false;
  try{const latest=await db.matchCycle.findFirst({where:{match_id:'demo'},orderBy:{cycle_no:'desc'},select:{id:true}});priorFictional=latest?!!await db.matchFixtureDetail.findUnique({where:{cycle_id:latest.id},select:{cycle_id:true}}):false}catch{priorFictional=false}
  const mode=await resolveFixtureMode(db,{envFictional,priorFictional});
  res.json({mode:mode.fictional?'FICTIONAL':'STANDARD',fictionalEnabled:mode.fictional,source:mode.source,envFictional,priorFictional,updatedAt:mode.updatedAt,updatedBy:mode.updatedBy});
 }catch(e){next(e)}});
 app.post('/api/admin/fixtures/mode',requireAdmin,adminLimit,async(req,res,next)=>{try{
  const parsed=z.object({fictionalEnabled:z.boolean(),reason:z.string().trim().min(5).max(200).refine(x=>!/[\u0000-\u001f\u007f]/.test(x))}).strict().safeParse(req.body);
  if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a valid fixture mode.');
  const setting=await setFixtureMode(db,parsed.data.fictionalEnabled,req.admin.id);
  res.json({mode:setting.fictional_enabled?'FICTIONAL':'STANDARD',fictionalEnabled:setting.fictional_enabled,source:'admin-setting',updatedAt:setting.updated_at,note:'Applies from the next match cycle.'});
 }catch(e){next(e)}});
 app.get('/api/admin/users',requireAdmin,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');
  const limitRaw=req.query.limit??'20',cursor=req.query.cursor,role=req.query.role,status=req.query.status,search=req.query.search;
  if(typeof limitRaw!=='string'||!/^\d{1,2}$/.test(limitRaw)||+limitRaw<1||+limitRaw>50||cursor!==undefined&&!uuid(cursor))return fail(res,400,'INVALID_CURSOR','Provide a valid cursor and limit from 1 to 50.');
  if(role!==undefined&&!['FAN','ADMIN'].includes(role))return fail(res,400,'INVALID_FILTER','Choose a valid role filter.');
  if(status!==undefined&&!['true','false'].includes(status))return fail(res,400,'INVALID_FILTER','Choose a valid status filter.');
  if(search!==undefined&&(typeof search!=='string'||search.length>100))return fail(res,400,'INVALID_FILTER','Search text is too long.');
  const term=typeof search==='string'?search.trim():'';
  const where={...(role?{role}:{}),...(status?{is_active:status==='true'}:{}),...(term?{OR:[{email_normalized:{contains:term.toLowerCase()}},{display_name:{contains:term,mode:'insensitive'}}]}:{})};
  const rows=await db.user.findMany({where,orderBy:{id:'asc'},take:+limitRaw+1,...(cursor?{cursor:{id:cursor},skip:1}:{})});
  const page=rows.slice(0,+limitRaw);
  const pub=u=>({id:u.id,email:u.email_normalized,name:u.display_name,role:u.role,isActive:u.is_active,deleted:Boolean(u.deleted_at),createdAt:u.created_at,avatarUrl:u.avatar_url??null});
  res.json({users:page.map(pub),nextCursor:rows.length>+limitRaw?page.at(-1).id:null});
 }catch(e){next(e)}});
 app.get('/api/admin/users/:id',requireAdmin,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');
  if(!uuid(req.params.id))return fail(res,404,'USER_NOT_FOUND','User not found.');
  const u=await db.user.findUnique({where:{id:req.params.id},select:{id:true,email_normalized:true,display_name:true,role:true,is_active:true,avatar_url:true,deleted_at:true,created_at:true,failed_login_attempts:true,account_locked_until:true}});
  if(!u)return fail(res,404,'USER_NOT_FOUND','User not found.');
  const count=async(model,where)=>{try{return typeof db[model]?.count==='function'?await db[model].count({where}):null}catch{return null}};
  const [predictions,chatMessages,reportsSubmitted,reportsAgainst]=await Promise.all([count('prediction',{user_id:u.id}),count('chatMessage',{user_id:u.id}),count('userReport',{reporter_id:u.id}),count('userReport',{target_user_id:u.id})]);
  res.json({user:{id:u.id,email:u.email_normalized,name:u.display_name,role:u.role,isActive:u.is_active,deleted:Boolean(u.deleted_at),createdAt:u.created_at,avatarUrl:u.avatar_url??null,failedLoginAttempts:u.failed_login_attempts,lockedUntil:u.account_locked_until},stats:{predictions,chatMessages,reportsSubmitted,reportsAgainst}});
 }catch(e){next(e)}});
 app.patch('/api/admin/users/:id',requireAdmin,adminLimit,async(req,res,next)=>{try{
  if(!uuid(req.params.id))return fail(res,404,'USER_NOT_FOUND','User not found.');
  const parsed=z.object({role:z.enum(['FAN','ADMIN']).optional(),isActive:z.boolean().optional(),reason:z.string().trim().min(5).max(200).refine(x=>!/[\u0000-\u001f\u007f]/.test(x))}).strict().safeParse(req.body);
  if(!parsed.success||(parsed.data.role===undefined&&parsed.data.isActive===undefined))return fail(res,400,'INVALID_INPUT','Provide a role or active change.');
  const target=await db.user.findUnique({where:{id:req.params.id}});
  if(!target)return fail(res,404,'USER_NOT_FOUND','User not found.');
  if(target.deleted_at)return fail(res,400,'ACCOUNT_DELETED','This account has been deleted.');
  if(req.admin.id===target.id)return fail(res,400,'SELF_MODIFICATION','You cannot modify your own account.');
  const demoting=target.role==='ADMIN'&&(parsed.data.role==='FAN'||parsed.data.isActive===false);
  if(demoting){
   const admins=await db.user.count({where:{role:'ADMIN',is_active:true}});
   if(admins<=1)return fail(res,409,'LAST_ADMIN','At least one active administrator is required.');
  }
  const data={...(parsed.data.role?{role:parsed.data.role}:{}),...(parsed.data.isActive!==undefined?{is_active:parsed.data.isActive}:{})};
  const updated=await db.user.update({where:{id:target.id},data});
  const actions=[];
  if(parsed.data.role&&parsed.data.role!==target.role)actions.push('USER_ROLE_CHANGED');
  if(parsed.data.isActive!==undefined&&parsed.data.isActive!==target.is_active)actions.push(parsed.data.isActive?'USER_REACTIVATED':'USER_DEACTIVATED');
  for(const action of actions){try{await db.adminAuditEvent?.create({data:{admin_id:req.admin.id,target_user_id:target.id,action,target_version:target.id,reason:parsed.data.reason}})}catch{}}
  res.json({user:{id:updated.id,email:updated.email_normalized,name:updated.display_name,role:updated.role,isActive:updated.is_active,deleted:Boolean(updated.deleted_at)}});
 }catch(e){next(e)}});
 app.get('/api/admin/teams/:id/players',requireAdmin,async(req,res,next)=>{try{res.set('Cache-Control','no-store');if(!uuid(req.params.id))return fail(res,404,'NOT_FOUND','Team not found.');const team=await db.team.findUnique({where:{id:req.params.id},select:{id:true,name:true,short_name:true,is_active:true,is_fictional_pool:true}});if(!team)return fail(res,404,'NOT_FOUND','Team not found.');const players=await db.player.findMany({where:{team_id:team.id},orderBy:[{batting_order:'asc'},{id:'asc'}],take:101,select:{id:true,name:true,role:true,is_active:true,batting_order:true,batting_skill:true,bowling_skill:true}});res.json({team:{id:team.id,name:team.name,shortName:team.short_name,active:team.is_active,fictional:team.is_fictional_pool},players:players.slice(0,100).map(p=>({id:p.id,name:p.name,role:p.role,active:p.is_active,battingOrder:p.batting_order,battingSkill:p.batting_skill,bowlingSkill:p.bowling_skill})),truncated:players.length>100})}catch(e){next(e)}});
 app.get('/api/admin/avatars',requireAdmin,async(req,res,next)=>{try{res.set('Cache-Control','no-store');const limit=req.query.limit??'20',cursor=req.query.cursor;if(typeof limit!=='string'||!/^\d{1,2}$/.test(limit)||+limit<1||+limit>50||cursor!==undefined&&!uuid(cursor))return fail(res,400,'INVALID_CURSOR','Invalid avatar cursor or limit.');const where={};if(cursor){const a=await db.fanAvatar.findUnique({where:{user_id:cursor},select:{user_id:true,updated_at:true}});if(!a)return fail(res,400,'INVALID_CURSOR','Avatar cursor not found.');where.OR=[{updated_at:{lt:a.updated_at}},{updated_at:a.updated_at,user_id:{lt:a.user_id}}]}const rows=await db.fanAvatar.findMany({where,orderBy:[{updated_at:'desc'},{user_id:'desc'}],take:+limit+1,select:{user_id:true,version:true,updated_at:true}});const page=rows.slice(0,+limit),users=await db.user.findMany({where:{id:{in:page.map(r=>r.user_id)}},select:{id:true,display_name:true,is_active:true,role:true}}),map=new Map(users.map(u=>[u.id,u]));res.json({avatars:page.map(a=>({userId:a.user_id,name:map.get(a.user_id)?.display_name??'Unknown',active:!!map.get(a.user_id)?.is_active,role:map.get(a.user_id)?.role??null,version:a.version,updatedAt:a.updated_at,avatarUrl:`/api/avatars/${a.user_id}?v=${a.version}`})),nextCursor:rows.length>+limit?page.at(-1).user_id:null})}catch(e){next(e)}});
 app.post('/api/admin/avatars/:id/remove',requireAdmin,adminLimit,async(req,res,next)=>{try{
  res.set('Cache-Control','no-store');if(!uuid(req.params.id))return fail(res,404,'NOT_FOUND','Avatar not found.');const parsed=reasonSchema.safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide the current avatar version and a reason of 5–200 characters without control characters.');const target=req.params.id,{expectedVersion,reason}=parsed.data;
  const outcome=await db.$transaction(async tx=>{const ids=[req.admin.id,target].sort();const locked=await tx.$queryRaw`SELECT id,role,is_active,avatar_url FROM users WHERE id IN (${ids[0]}::uuid,${ids[1]}::uuid) ORDER BY id FOR UPDATE`;const actor=locked.find(x=>x.id===req.admin.id),user=locked.find(x=>x.id===target);if(!actor?.is_active||actor.role!=='ADMIN')return 'UNAUTHORIZED';if(!user||user.role!=='FAN')return 'NOT_FOUND';const avatar=await tx.fanAvatar.findUnique({where:{user_id:target},select:{version:true}});if(!avatar||avatar.version!==expectedVersion)return 'CHANGED';await tx.fanAvatar.delete({where:{user_id:target}});const expectedUrl=`/api/avatars/${target}?v=${expectedVersion}`;if(user.avatar_url===expectedUrl)await tx.user.update({where:{id:target},data:{avatar_url:null}});await tx.adminAuditEvent.create({data:{admin_id:req.admin.id,target_user_id:target,action:'AVATAR_REMOVED',target_version:expectedVersion,reason}});return 'REMOVED'});
  if(outcome==='UNAUTHORIZED')return fail(res,403,'FORBIDDEN','Administrator access required.');if(outcome==='NOT_FOUND')return fail(res,404,'NOT_FOUND','Avatar not found.');if(outcome==='CHANGED')return fail(res,409,'AVATAR_CHANGED','The photo has changed or was already removed. Refresh before taking action.');res.json({status:'removed'});
 }catch(e){next(e)}});
 app.get('/api/admin/audit',requireAdmin,async(_req,res,next)=>{try{res.set('Cache-Control','no-store');const rows=await db.adminAuditEvent.findMany({orderBy:[{created_at:'desc'},{id:'desc'}],take:50,select:{id:true,admin_id:true,target_user_id:true,target_version:true,action:true,reason:true,created_at:true}});res.json({events:rows.map(x=>({id:x.id,adminId:x.admin_id,targetUserId:x.target_user_id,targetVersion:x.target_version,action:x.action,reason:x.reason,createdAt:x.created_at}))})}catch(e){next(e)}});
}
