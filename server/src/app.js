import {registerWorkerRequestRoutes} from './admin/worker-requests.js';
import {aiServiceEnabled,lockAiServiceEnabled,registerAiHealthRoutes} from './ai/service-gate.js';
import {factualCommentary} from './ai/factual-commentary.js';
import {logAiFailure} from './ai/provider.js';
import {registerCustomPoll} from './matches/custom-poll.js';
import {registerFanProgress} from './fans/progress.js';
import {registerVisuals} from './matches/visuals.js';
import {registerProbabilityReplay} from './matches/probability-replay.js';
import {registerMatchPoll} from './matches/poll.js';
import {registerMatchReactions} from './matches/reactions.js';
import {registerFanFavorites} from './fans/favorites.js';
import {registerProfiles} from './fixtures/profiles.js';
import {registerFanAchievements} from './fans/achievements.js';
import {registerWinProbability} from './matches/probability.js';
import {registerAnalyticsRoutes} from './matches/analytics.js';
import {registerGlobalLeaderboards} from './fans/leaderboards.js';
import {registerAdminOperations} from './admin/operations.js'
import {registerOps} from './admin/ops.js';
import {registerServiceMonitoring} from './admin/services.js';
import {registerServicePolicy,serviceMode} from './admin/service-policy.js';
import {registerAvatarRoutes} from './avatars/routes.js';
import {registerFanHistory} from './fans/history.js';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import {answerFromFacts} from './ai/ask.js';
import {getScorecard} from './matches/scorecard.js';
import {registerHistoryRoutes} from './matches/history.js';
import {registerPushRoutes} from './push/routes.js';
import {registerUserReports} from './reports/routes.js';
import {accountLocked,hashResetToken,tokenStale,LOCKOUT_THRESHOLD,LOCKOUT_DURATION_MS,RESET_TOKEN_TTL_MS} from './auth/lifecycle.js';
import {deleteAvatarFiles} from './avatars/storage.js';
import {randomBytes,randomUUID} from 'node:crypto';

const signupSchema = z.object({email:z.string().trim().email().max(254),name:z.string().trim().min(2).max(80),password:z.string().min(8).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password must not exceed 72 UTF-8 bytes')}).strict();
const loginSchema = z.object({email:z.string().trim().email().max(254),password:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72)}).strict();
const DUMMY_PASSWORD_HASH='$2a$12$hwK9P8hhzxU0DFpM6NHc7eW3EynPpajb5WlmgP/7OzQVxMObmEeei';
const safeAvatar = u => {const prefix=`/api/avatars/${u.id}?v=`;return typeof u.avatar_url==='string'&&u.avatar_url.startsWith(prefix)&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.avatar_url.slice(prefix.length))?u.avatar_url:null};
const publicUser = u => ({id:u.id,email:u.email_normalized,name:u.display_name,role:u.role,avatarUrl:safeAvatar(u)});
const fail = (res,status,code,message)=>res.status(status).json({error:{code,message}});
// Dependencies are injected so HTTP contracts can be tested without external services.
export function createApp({db,redis,jwtSecret,origin='http://localhost:5173',authLimiter,reactionReadLimiter=authLimiter,chatLimiter,moderateChat,askLimiter,classifyQuestion,simulatorManager,pushPublicKey,avatarStorage=process.env.AVATAR_STORAGE||'database',aiProviderConfigured=!!(process.env.GEMINI_API_KEY||process.env.AICREDITS_API_KEY||process.env.AI_API_KEY),servicePolicyMode=serviceMode(),hubHealth,supervisorClient,supervisorRecovery,mailer,predictionLimiter}) {
  if(!db || !jwtSecret || jwtSecret.length<32 || !authLimiter) throw new Error('Database, authentication limiter and a JWT secret of at least 32 characters are required');
  const policyMode=servicePolicyMode==='development'?'development':'competition';
  const aiEnabledSafe=async key=>{try{return await aiServiceEnabled(db,key,policyMode)}catch{return false}};
  const app=express();
  app.disable('x-powered-by');app.use(helmet());app.use(cors({origin}));app.use(express.json({limit:'16kb'}));
  app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
  app.get('/api/ready',async(_req,res)=>{try{await db.$queryRaw`SELECT 1`;if(!redis?.isReady) throw Error('Redis unavailable');await redis.ping();res.json({status:'ready'});}catch{fail(res,503,'NOT_READY','Dependencies are unavailable');}});
  // Fail closed if the shared auth rate-limit service is unavailable.
  const limitAuth=async(req,res,next)=>{try{const result=await authLimiter(req.ip);if(!result.allowed){res.set('Retry-After',String(result.retryAfter));return fail(res,429,'RATE_LIMITED','Too many authentication attempts. Try again later.');}next();}catch{return fail(res,503,'AUTH_UNAVAILABLE','Authentication temporarily unavailable');}};
  app.post('/api/auth/signup',limitAuth,async(req,res,next)=>{try{const parsed=signupSchema.safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a valid name, email and password of at least 8 characters.');const {name,password}=parsed.data;const email=parsed.data.email.toLowerCase();const passwordHash=await bcrypt.hash(password,12);const user=await db.user.create({data:{email_normalized:email,display_name:name,password_hash:passwordHash,role:'FAN'}});const token=jwt.sign({role:user.role},jwtSecret,{algorithm:'HS256',subject:user.id,jwtid:randomUUID(),issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'2h'});res.status(201).json({token,user:publicUser(user)});}catch(e){if(e.code==='P2002')return fail(res,409,'EMAIL_EXISTS','An account with this email already exists.');next(e);}});
  app.post('/api/auth/login',limitAuth,async(req,res,next)=>{try{const parsed=loginSchema.safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a valid email and password.');const user=await db.user.findUnique({where:{email_normalized:parsed.data.email.toLowerCase()}});const passwordMatches=await bcrypt.compare(parsed.data.password,user?.password_hash||DUMMY_PASSWORD_HASH);const valid=Boolean(user?.is_active&&passwordMatches);const now=new Date();if(user?.is_active&&accountLocked(user,now))return fail(res,423,'ACCOUNT_LOCKED','Too many failed attempts. Try again later.');if(user?.is_active&&!valid){const fails=(Number.isInteger(user.failed_login_attempts)?user.failed_login_attempts:0)+1;await db.user.update?.({where:{id:user.id},data:{failed_login_attempts:fails,...(fails>=LOCKOUT_THRESHOLD?{account_locked_until:new Date(now.getTime()+LOCKOUT_DURATION_MS)}:{})}});await db.loginAttempt?.create({data:{user_id:user.id,email_normalized:parsed.data.email.toLowerCase(),success:false,ip_address:req.ip}}).catch(()=>{})}if(!valid)return fail(res,401,'INVALID_CREDENTIALS','Invalid email or password.');await db.loginAttempt?.create({data:{user_id:user.id,email_normalized:parsed.data.email.toLowerCase(),success:true,ip_address:req.ip}}).catch(()=>{});if(user&&(user.failed_login_attempts>0||user.account_locked_until))await db.user.update?.({where:{id:user.id},data:{failed_login_attempts:0,account_locked_until:null}});const token=jwt.sign({role:user.role},jwtSecret,{algorithm:'HS256',subject:user.id,jwtid:randomUUID(),issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'2h'});res.json({token,user:publicUser(user)});}catch(e){next(e);}});
  function requireRole(role){return async function(req,res,next){
    const match=/^Bearer\s+(\S+)$/i.exec(req.get('authorization')||'');if(!match)return fail(res,401,'UNAUTHORIZED','Sign in to continue.');
    try{const claims=jwt.verify(match[1],jwtSecret,{algorithms:['HS256'],issuer:'krikbuzz-live',audience:'krikbuzz-client'});if(typeof claims.sub!=='string')return fail(res,401,'UNAUTHORIZED','Invalid token.');const user=await db.user.findUnique({where:{id:claims.sub},select:{id:true,role:true,is_active:true,password_changed_at:true,tokens_valid_after:true}});if(!user?.is_active)return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');if(tokenStale(user,claims))return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');if(typeof claims.jti==='string'&&db.userSessionRevocation){const revoked=await db.userSessionRevocation.findUnique({where:{jti:claims.jti}});if(revoked)return fail(res,401,'UNAUTHORIZED','Session has been signed out.')}if(Array.isArray(role)?!role.includes(user.role):user.role!==role)return fail(res,403,'FORBIDDEN',Array.isArray(role)?'Invalid or expired session.':role==='FAN'?'Only fans can participate.':'Administrator access required.');if(role==='FAN')req.fan=user;else if(role==='ADMIN')req.admin=user;else req.user=user;next()}catch(e){if(e.name==='JsonWebTokenError'||e.name==='TokenExpiredError'||e.name==='NotBeforeError')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');next(e)}
  }}
  const requireFan=requireRole('FAN'),requireAdmin=requireRole('ADMIN');
  const requireAuth=requireRole(['FAN','ADMIN']);
  // Revalidate opted-in fan sessions on reload. Never return an admin session or cache a profile.
  app.get('/api/auth/session',requireFan,async(req,res,next)=>{
    try{
      res.set('Cache-Control','private, no-store');
      const user=await db.user.findUnique({where:{id:req.fan.id},select:{id:true,email_normalized:true,display_name:true,avatar_url:true,role:true,is_active:true}});
      if(!user?.is_active||user.role!=='FAN')return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');
      res.json({user:publicUser(user)});
    }catch(e){next(e)}
  });
  // Account lifecycle: password change/reset, session revocation, profile
  // edit and anonymizing account deletion. Email delivery for resets is not
  // configured in this dev build; reset links are logged server-side.
  const passwordSchema=z.string().min(8).refine(p=>Buffer.byteLength(p,'utf8')<=72,'Password must not exceed 72 UTF-8 bytes');
  const countLoginFailure=async(user)=>{const fails=(Number.isInteger(user.failed_login_attempts)?user.failed_login_attempts:0)+1;await db.user.update?.({where:{id:user.id},data:{failed_login_attempts:fails,...(fails>=LOCKOUT_THRESHOLD?{account_locked_until:new Date(Date.now()+LOCKOUT_DURATION_MS)}:{})}});return fails};
  app.post('/api/auth/change-password',requireAuth,async(req,res,next)=>{try{
    const parsed=z.object({currentPassword:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72),newPassword:passwordSchema}).strict().safeParse(req.body);
    if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide your current password and a new password of at least 8 characters.');
    const user=await db.user.findUnique({where:{id:req.user.id}});
    if(!user?.is_active)return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');
    if(!await bcrypt.compare(parsed.data.currentPassword,user.password_hash||DUMMY_PASSWORD_HASH)){await countLoginFailure(user);return fail(res,401,'INVALID_CREDENTIALS','Current password is incorrect.')}
    const now=new Date();
    await db.user.update({where:{id:user.id},data:{password_hash:await bcrypt.hash(parsed.data.newPassword,12),password_changed_at:now,tokens_valid_after:now,failed_login_attempts:0,account_locked_until:null}});
    res.json({message:'Password changed. Please sign in again on other devices.'});
  }catch(e){next(e)}});
  app.post('/api/auth/logout',requireAuth,async(req,res,next)=>{try{
    const authz=/^Bearer\s+(\S+)$/i.exec(req.get('authorization')||'');
    let claims=null;try{claims=authz?jwt.decode(authz[1]):null}catch{claims=null}
    if(typeof claims?.jti==='string'&&db.userSessionRevocation)await db.userSessionRevocation.create({data:{user_id:req.user.id,jti:claims.jti,expires_at:typeof claims.exp==='number'?new Date(claims.exp*1000):new Date(Date.now()+7200000)}});
    res.json({message:'Logged out.'});
  }catch(e){next(e)}});
  app.post('/api/auth/logout-all',requireAuth,async(req,res,next)=>{try{
    await db.user.update({where:{id:req.user.id},data:{tokens_valid_after:new Date()}});
    res.json({message:'All sessions signed out. Please sign in again.'});
  }catch(e){next(e)}});
  app.post('/api/auth/request-reset',limitAuth,async(req,res,next)=>{try{
    const parsed=z.object({email:z.string().trim().email().max(254)}).strict().safeParse(req.body);
    if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a valid email address.');
    const user=await db.user.findUnique({where:{email_normalized:parsed.data.email.toLowerCase()}});
    if(user?.is_active&&db.passwordResetToken){
      const token=randomBytes(32).toString('hex'),now=new Date(),expiresAt=new Date(now.getTime()+RESET_TOKEN_TTL_MS);
      const issue=async tx=>{
        await tx.passwordResetToken.updateMany({where:{user_id:user.id,used_at:null},data:{used_at:now}});
        await tx.passwordResetToken.create({data:{user_id:user.id,token_hash:hashResetToken(token),expires_at:expiresAt}});
      };
      if(db.$transaction)await db.$transaction(issue);else await issue(db);
      if(mailer?.configured){try{await mailer.sendPasswordReset({to:user.email_normalized,token})}catch(error){console.error(`[password-reset] delivery failed for user ${user.id}: ${error.message}`)}}
      else console.warn(`[password-reset] mailer not configured; reset link NOT delivered for user ${user.id} (set SMTP_URL to enable email delivery)`);
    }
    res.json({message:'If an account exists for that email, a password reset link has been sent.'});
  }catch(e){next(e)}});
  app.post('/api/auth/reset-password',limitAuth,async(req,res,next)=>{try{
    const parsed=z.object({token:z.string().min(16).max(128),newPassword:passwordSchema}).strict().safeParse(req.body);
    if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a valid reset token and a new password of at least 8 characters.');
    const row=db.passwordResetToken?await db.passwordResetToken.findUnique({where:{token_hash:hashResetToken(parsed.data.token)}}):null;
    const now=new Date();
    if(!row||row.used_at||new Date(row.expires_at)<=now)return fail(res,400,'INVALID_RESET_TOKEN','Reset link is invalid or expired.');
    const user=await db.user.findUnique({where:{id:row.user_id}});
    if(!user?.is_active)return fail(res,400,'INVALID_RESET_TOKEN','Reset link is invalid or expired.');
    const hash=await bcrypt.hash(parsed.data.newPassword,12);
    const apply=async tx=>{
      await tx.passwordResetToken.update({where:{id:row.id},data:{used_at:now}});
      await tx.passwordResetToken.updateMany({where:{user_id:user.id,used_at:null},data:{used_at:now}});
      await tx.user.update({where:{id:user.id},data:{password_hash:hash,password_changed_at:now,tokens_valid_after:now,failed_login_attempts:0,account_locked_until:null}});
    };
    if(db.$transaction)await db.$transaction(apply);else await apply(db);
    res.json({message:'Password reset. Please sign in with your new password.'});
  }catch(e){next(e)}});
  app.patch('/api/auth/profile',requireAuth,async(req,res,next)=>{try{
    const parsed=z.object({displayName:z.string().trim().min(2).max(80)}).strict().safeParse(req.body);
    if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide a display name of 2 to 80 characters.');
    const user=await db.user.update({where:{id:req.user.id},data:{display_name:parsed.data.displayName}});
    res.json({user:publicUser(user)});
  }catch(e){next(e)}});
  // Deletion anonymizes the row (history keeps FK integrity under a tombstone
  // identity), removes the avatar, and kills every session.
  app.delete('/api/auth/account',requireAuth,async(req,res,next)=>{try{
    const parsed=z.object({password:z.string().min(1).refine(p=>Buffer.byteLength(p,'utf8')<=72)}).strict().safeParse(req.body);
    if(!parsed.success)return fail(res,400,'INVALID_INPUT','Confirm your current password to delete your account.');
    const user=await db.user.findUnique({where:{id:req.user.id}});
    if(!user?.is_active)return fail(res,401,'UNAUTHORIZED','Invalid or expired session.');
    if(!await bcrypt.compare(parsed.data.password,user.password_hash||DUMMY_PASSWORD_HASH))return fail(res,401,'INVALID_CREDENTIALS','Current password is incorrect.');
    const now=new Date();
    await db.user.update({where:{id:user.id},data:{email_normalized:`deleted-${user.id}@deleted.invalid`,display_name:'Deleted fan',password_hash:await bcrypt.hash(randomBytes(32).toString('hex'),12),is_active:false,avatar_url:null,password_changed_at:now,tokens_valid_after:now,failed_login_attempts:0,account_locked_until:null,deleted_at:now}});
    await db.fanAvatar?.deleteMany({where:{user_id:user.id}}).catch(()=>{});
    deleteAvatarFiles(user.id);
    res.json({message:'Account deleted.'});
  }catch(e){next(e)}});
  const limitPush=async(req,res,next)=>{try{const result=await authLimiter(`push:${req.ip}`);if(!result.allowed){res.set('Retry-After',String(result.retryAfter));return fail(res,429,'RATE_LIMITED','Too many notification requests. Try again later.')}next()}catch{return fail(res,503,'PUSH_UNAVAILABLE','Notification management is temporarily unavailable.')}};
  registerPushRoutes(app,{db,requireFan,limitAuth:limitPush,publicKey:pushPublicKey});
  registerProfiles(app,{db,fail});
  registerWinProbability(app,{db,fail,requireAdmin,authLimiter});
  registerProbabilityReplay(app,{db,fail,reactionReadLimiter});
  registerVisuals(app,{db,fail,reactionReadLimiter});
  registerAnalyticsRoutes(app,{db,fail});
  registerMatchReactions(app,{db,requireFan,authLimiter,reactionReadLimiter,fail});
  registerMatchPoll(app,{db,requireFan,authLimiter,reactionReadLimiter,fail});
  registerCustomPoll(app,{db,requireFan,requireAdmin,authLimiter,reactionReadLimiter,fail});
  registerHistoryRoutes(app,{db,requireFan,fail,aiEnabledSafe});
  registerFanHistory(app,{db,requireFan,fail});
  registerFanAchievements(app,{db,requireFan});
  registerFanProgress(app,{db,requireFan,authLimiter,fail});
  registerFanFavorites(app,{db,requireFan,authLimiter,fail});
  registerAvatarRoutes(app,{db,requireFan,authLimiter,fail,storage:avatarStorage});
  registerUserReports(app,{db,requireFan,requireAdmin,fail});
  registerAiHealthRoutes(app,{requireAdmin,redis});
  registerAdminOperations(app,{db,requireAdmin,authLimiter,fail,aiConfigured:aiProviderConfigured});
  registerOps(app,{db,redis,requireAdmin,aiConfigured:aiProviderConfigured});registerServiceMonitoring(app,{db,redis,requireAdmin,simulatorManager,hubHealth,mode:servicePolicyMode==='development'?'development':'competition'});
  registerServicePolicy(app,{db,requireAdmin,jwtSecret,authLimiter,mode:servicePolicyMode==='development'?'development':'competition'});
  registerWorkerRequestRoutes(app,{db,requireAdmin,authLimiter,mode:policyMode,supervisorClient,supervisorRecovery});
  app.post('/api/matches/:id/simulate',requireAdmin,async(req,res,next)=>{try{const match=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});if(!match)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');if(req.params.id!=='demo')return fail(res,409,'UNSUPPORTED_MATCH','Simulator management is only enabled for the demo match.');if(!simulatorManager)return fail(res,503,'SIMULATOR_UNAVAILABLE','Simulator management is unavailable.');if(servicePolicyMode==='development'){const policy=await db.servicePolicy.findUnique({where:{service_key:'simulator'}});if(!policy)return fail(res,503,'SIMULATOR_UNAVAILABLE','Simulator policy is unavailable.');if(policy.desired_enabled===false)return fail(res,409,'SIMULATOR_PAUSED','Resume the simulator before starting it.')}try{await simulatorManager.ensure(req.params.id);return res.json({status:'running',matchId:req.params.id})}catch{return fail(res,503,'SIMULATOR_UNAVAILABLE','Simulator could not be confirmed running.')}}catch(e){next(e)}});
  app.get('/api/admin/status',requireAdmin,async(_req,res,next)=>{try{const match=await db.match.findUnique({where:{id:'demo'},select:{id:true,status:true,last_seq:true,updated_at:true,rel_current_innings_id:{select:{rel_cycle_id:{select:{rotation_mode:true}}}}}});let simulator={running:false};try{if(simulatorManager)simulator=await simulatorManager.status('demo')}catch{simulator={running:false,unavailable:true}}if(match?.last_seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer range');const lastBall=await db.ball.findFirst({where:{match_id:'demo'},orderBy:{seq:'desc'},select:{created_at:true}});const pendingBallEvents=await db.outboxEvent.count({where:{event_type:'BALL_COMMITTED',dispatched_at:null}});const [pendingAiJobs,oldestAiJob,failedAiJobs]=await Promise.all([db.outboxEvent.count({where:{event_type:'COMMENTARY_REQUESTED',dispatched_at:null}}),db.outboxEvent.findFirst({where:{event_type:'COMMENTARY_REQUESTED',dispatched_at:null},orderBy:{created_at:'asc'},select:{created_at:true}}),db.outboxEvent.count({where:{event_type:'COMMENTARY_REQUESTED',dispatched_at:{not:null},last_error_code:'AI_GENERATION_FAILED'}})]);res.json({simulator,match:match?{id:match.id,status:match.status,lastSeq:Number(match.last_seq),lastBallAt:lastBall?.created_at||null,rotationMode:match.rel_current_innings_id?.rel_cycle_id?.rotation_mode||null}:null,queues:{pendingBallEvents,pendingAiJobs,oldestAiJobAt:oldestAiJob?.created_at||null,failedAiJobs},redis:redis?.isReady?'connected':'unavailable'})}catch(e){next(e)}});
  const predictionSchema=z.object({innings:z.number().int().positive().max(2147483647),over:z.number().int().positive().max(32767),bucket:z.enum(['0-5','6-10','11+'])}).strict();
  const toBucket={'0-5':'LOW','6-10':'MID','11+':'HIGH'},fromBucket={LOW:'0-5',MID:'6-10',HIGH:'11+'};
  app.post('/api/matches/:id/predictions',requireFan,async(req,res,next)=>{try{if(predictionLimiter){let limit;try{limit=await predictionLimiter(req.fan.id)}catch{return fail(res,503,'PREDICTION_UNAVAILABLE','Prediction service is temporarily unavailable.')}if(!limit.allowed){res.set('Retry-After',String(limit.retryAfter||60));return fail(res,429,'RATE_LIMITED','Too many prediction attempts. Please try again later.')}}const parsed=predictionSchema.safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide valid innings, over and bucket.');const result=await db.$transaction(async tx=>{const locked=await tx.$queryRaw`SELECT id FROM matches WHERE id=${req.params.id} FOR UPDATE`;if(!locked.length)return {error:404};const match=await tx.match.findUnique({where:{id:req.params.id},select:{prediction_over_id:true}});if(!match.prediction_over_id)return {error:409};await tx.$queryRaw`SELECT id FROM overs WHERE id=${match.prediction_over_id}::uuid FOR UPDATE`;const target=await tx.over.findUnique({where:{id:match.prediction_over_id},include:{rel_innings_id:{select:{ordinal:true,match_id:true}}}});if(!target||target.status!=='OPEN'||target.match_id!==req.params.id||target.rel_innings_id.ordinal!==parsed.data.innings||target.over_no!==parsed.data.over)return {error:409};const existing=await tx.prediction.findUnique({where:{user_id_over_id:{user_id:req.fan.id,over_id:target.id}}});if(existing)return {error:409};const p=await tx.prediction.create({data:{user_id:req.fan.id,over_id:target.id,bucket:toBucket[parsed.data.bucket]}});return {prediction:{id:p.id,innings:target.rel_innings_id.ordinal,over:target.over_no,bucket:parsed.data.bucket,status:p.status,points:p.points,createdAt:p.created_at}}});if(result.error===404)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');if(result.error===409)return fail(res,409,'PREDICTION_UNAVAILABLE','Prediction already submitted or the window has closed.');return res.status(201).json(result.prediction)}catch(e){if(e.code==='P2002')return fail(res,409,'PREDICTION_UNAVAILABLE','Prediction already submitted or the window has closed.');next(e)}});
  app.get('/api/matches/:id/my-predictions',requireFan,async(req,res,next)=>{try{const exists=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});if(!exists)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const rows=await db.prediction.findMany({where:{user_id:req.fan.id,rel_over_id:{match_id:req.params.id}},orderBy:{created_at:'desc'},take:100,include:{rel_over_id:{include:{rel_innings_id:{include:{rel_cycle_id:{select:{cycle_no:true}}}}}}}});res.json({predictions:rows.map(p=>({id:p.id,bucket:fromBucket[p.bucket],status:p.status,points:p.points,createdAt:p.created_at,innings:p.rel_over_id.rel_innings_id.ordinal,inningsNo:p.rel_over_id.rel_innings_id.innings_no,over:p.rel_over_id.over_no,cycle:p.rel_over_id.rel_innings_id.rel_cycle_id.cycle_no,actualBucket:p.rel_over_id.actual_bucket?fromBucket[p.rel_over_id.actual_bucket]:null,actualRuns:p.rel_over_id.status==='COMPLETE'?p.rel_over_id.runs:null}))})}catch(e){next(e)}});
  registerGlobalLeaderboards(app,{db,fail});
  app.get('/api/matches/:id/leaderboard',async(req,res,next)=>{try{const exists=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});if(!exists)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const cycle=await db.matchCycle.findFirst({where:{match_id:req.params.id},orderBy:{cycle_no:'desc'},select:{id:true,cycle_no:true}});if(!cycle)return res.json({leaderboard:[],cycle:null});const rows=await db.$queryRaw`SELECT l.rank,l.user_id,u.display_name,l.total_points,l.correct_predictions,l.scored_predictions FROM cycle_leaderboard l JOIN users u ON u.id=l.user_id WHERE l.cycle_id=${cycle.id}::uuid ORDER BY l.rank`;const safe=n=>{if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Leaderboard value exceeds safe JSON integer');return Number(n)};res.json({cycle:cycle.cycle_no,leaderboard:rows.map(r=>({rank:safe(r.rank),user:{id:r.user_id,name:r.display_name},points:safe(r.total_points),correctPredictions:safe(r.correct_predictions),scoredPredictions:safe(r.scored_predictions)}))})}catch(e){next(e)}});
  // Only approved messages enter the public feed. Moderation/network failures fail closed.
  app.get('/api/matches/:id/chat',async(req,res,next)=>{try{const match=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});if(!match)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const rows=await db.$queryRaw`SELECT c.id,c.match_id,c.text,c.created_at,u.id AS user_id,u.display_name,cy.cycle_no FROM matches m JOIN innings i ON i.id=m.current_innings_id JOIN match_cycles cy ON cy.id=i.cycle_id JOIN chat_messages c ON c.match_id=m.id AND c.cycle_id=i.cycle_id JOIN users u ON u.id=c.user_id WHERE m.id=${req.params.id} ORDER BY c.created_at DESC,c.id DESC LIMIT 50`;res.json({messages:rows.reverse().map(m=>({id:m.id,matchId:m.match_id,cycle:m.cycle_no,text:m.text,createdAt:m.created_at,user:{id:m.user_id,name:m.display_name}}))})}catch(e){next(e)}});
  app.post('/api/matches/:id/chat',requireFan,async(req,res,next)=>{try{const parsed=z.object({text:z.string().trim().min(1).max(300),cycle:z.number().int().positive().max(2147483647).optional()}).strict().safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Message must contain 1–300 characters.');const match=await db.match.findUnique({where:{id:req.params.id},select:{id:true,rel_current_innings_id:{select:{cycle_id:true,rel_cycle_id:{select:{cycle_no:true,status:true}}}}}});if(!match)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const active=match.rel_current_innings_id;if(!active||active.rel_cycle_id.status!=='LIVE'||parsed.data.cycle!==undefined&&parsed.data.cycle!==active.rel_cycle_id.cycle_no)return fail(res,409,'MATCH_CHANGED','The match changed. Please try again.');if(!chatLimiter||!moderateChat)return fail(res,503,'CHAT_UNAVAILABLE','Chat moderation is unavailable.');if(!await aiEnabledSafe('moderation'))return fail(res,503,'MODERATION_UNAVAILABLE','Chat moderation is temporarily unavailable.');let limit;try{limit=await chatLimiter(req.params.id,req.fan.id)}catch(e){logAiFailure('chat-redis-limiter',e);return fail(res,503,'CHAT_UNAVAILABLE','Chat is temporarily unavailable.')}if(!limit.allowed){res.set('Retry-After',String(limit.retryAfter));return fail(res,429,'RATE_LIMITED','Too many messages. Please wait before trying again.')}let decision;try{decision=await moderateChat(parsed.data.text)}catch(e){logAiFailure('chat-moderation',e);return fail(res,503,'MODERATION_UNAVAILABLE','Chat moderation is temporarily unavailable.')}if(decision==='block')return fail(res,422,'MESSAGE_REJECTED','This message could not be posted. Please keep chat respectful.');if(decision!=='allow')return fail(res,503,'MODERATION_UNAVAILABLE','Chat moderation is temporarily unavailable.');const message=await db.$transaction(async tx=>{if(!await lockAiServiceEnabled(tx,'moderation',policyMode))return {policyDisabled:true};const rows=await tx.$queryRaw`SELECT i.cycle_id,cy.cycle_no,cy.status FROM matches m LEFT JOIN innings i ON i.id=m.current_innings_id LEFT JOIN match_cycles cy ON cy.id=i.cycle_id WHERE m.id=${req.params.id} FOR UPDATE OF m`;if(!rows.length||rows[0].cycle_id!==active.cycle_id||rows[0].status!=='LIVE')return null;const inserted=await tx.$queryRaw`INSERT INTO chat_messages (match_id,cycle_id,user_id,text) VALUES (${req.params.id},${active.cycle_id}::uuid,${req.fan.id}::uuid,${parsed.data.text}) RETURNING id`;const m=await tx.chatMessage.findUniqueOrThrow({where:{id:inserted[0].id},include:{rel_user_id:{select:{id:true,display_name:true}}}});const payload={id:m.id,matchId:m.match_id,cycle:active.rel_cycle_id.cycle_no,text:m.text,createdAt:m.created_at.toISOString(),user:{id:m.rel_user_id.id,name:m.rel_user_id.display_name}};await tx.outboxEvent.create({data:{match_id:m.match_id,event_type:'CHAT_CREATED',payload:{message:payload},idempotency_key:`chat:${m.id}`}});return payload});if(message?.policyDisabled)return fail(res,503,'MODERATION_UNAVAILABLE','Chat moderation is temporarily unavailable.');if(!message)return fail(res,409,'MATCH_CHANGED','The match changed. Please try again.');res.status(201).json(message)}catch(e){if(e.code==='AI_POLICY_UNAVAILABLE')return fail(res,503,'MODERATION_UNAVAILABLE','Chat moderation is temporarily unavailable.');next(e)}});
  app.post('/api/matches/:id/ask',async(req,res,next)=>{try{if(req.query.lang!==undefined&&!['en','hi'].includes(req.query.lang))return fail(res,400,'INVALID_LANGUAGE','Choose English or Hindi.');const parsed=z.object({question:z.string().trim().min(1).max(300),cycle:z.number().int().positive().max(2147483647).optional()}).strict().safeParse(req.body);if(!parsed.success)return fail(res,400,'INVALID_INPUT','Question must contain 1–300 characters.');const match=await db.match.findUnique({where:{id:req.params.id},select:{id:true,rel_current_innings_id:{select:{cycle_id:true,rel_cycle_id:{select:{cycle_no:true}}}}}});if(!match)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const active=match.rel_current_innings_id;if(parsed.data.cycle!==undefined&&parsed.data.cycle!==active?.rel_cycle_id.cycle_no)return fail(res,409,'MATCH_CHANGED','The match changed. Please ask again.');if(!askLimiter||!classifyQuestion)return fail(res,503,'ASK_UNAVAILABLE','Match questions are temporarily unavailable.');if(!await aiEnabledSafe('ask'))return fail(res,503,'ASK_UNAVAILABLE','Match questions are temporarily unavailable.');let limit;try{limit=await askLimiter(req.ip)}catch(e){logAiFailure('ask-redis-limiter',e);return fail(res,503,'ASK_UNAVAILABLE','Match questions are temporarily unavailable.')}if(!limit.allowed){res.set('Retry-After',String(limit.retryAfter));return fail(res,429,'RATE_LIMITED','Too many questions. Please try again later.')}let intent;try{intent=await classifyQuestion(parsed.data.question)}catch(e){logAiFailure('ask-classifier',e);return fail(res,503,'ASK_UNAVAILABLE','Match questions are temporarily unavailable.')}let answer;try{answer=await answerFromFacts(db,req.params.id,intent,active?.cycle_id??null,req.query.lang||'en')}catch(e){if(e.code==='MATCH_CHANGED')return fail(res,409,'MATCH_CHANGED','The match changed. Please ask again.');throw e}if(answer===null)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');if(!await aiEnabledSafe('ask'))return fail(res,503,'ASK_UNAVAILABLE','Match questions are temporarily unavailable.');res.json({answer})}catch(e){next(e)}});
  app.get('/api/matches',async(_req,res,next)=>{try{const matches=await db.match.findMany({select:{id:true,status:true,last_seq:true,overs_limit:true,rel_team_a_id:{select:{name:true,short_name:true}},rel_team_b_id:{select:{name:true,short_name:true}},rel_current_innings_id:{select:{ordinal:true,runs:true,wickets:true,legal_balls:true,rel_cycle_id:{select:{cycle_no:true,rotation_mode:true}}}},rel_prediction_over_id:{select:{over_no:true,status:true,rel_innings_id:{select:{ordinal:true,innings_no:true}}}}},orderBy:{id:'asc'}});res.json({matches:matches.map(m=>{if(m.last_seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer range');const i=m.rel_current_innings_id;return {id:m.id,status:m.status,seq:Number(m.last_seq),cycle:i?{number:i.rel_cycle_id.cycle_no,rotationMode:i.rel_cycle_id.rotation_mode}:null,oversLimit:m.overs_limit,teamA:m.rel_team_a_id,teamB:m.rel_team_b_id,score:i?{ordinal:i.ordinal,runs:i.runs,wickets:i.wickets,legal_balls:i.legal_balls}:null,nextPrediction:m.rel_prediction_over_id};})});}catch(e){next(e);}});
  // Both reads are public. The snapshot and its cursor come from the same DB snapshot.
  app.get('/api/matches/:id',async(req,res,next)=>{try{const result=await db.$transaction(async tx=>{const m=await tx.match.findUnique({where:{id:req.params.id},include:{rel_team_a_id:true,rel_team_b_id:true,rel_current_innings_id:{include:{rel_cycle_id:{select:{cycle_no:true,rotation_mode:true}}}},rel_prediction_over_id:{include:{rel_innings_id:true}}}});if(!m)return null;if(m.last_seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer range');const i=m.rel_current_innings_id;return {id:m.id,status:m.status,seq:Number(m.last_seq),firstBallInMs:i?.innings_no===1&&i.legal_balls===0&&i.runs===0&&i.wickets===0&&m.next_ball_at?Math.max(0,m.next_ball_at.getTime()-Date.now()):null,cycle:i?{number:i.rel_cycle_id.cycle_no,rotationMode:i.rel_cycle_id.rotation_mode}:null,oversLimit:m.overs_limit,teamA:{id:m.rel_team_a_id.id,name:m.rel_team_a_id.name,shortName:m.rel_team_a_id.short_name},teamB:{id:m.rel_team_b_id.id,name:m.rel_team_b_id.name,shortName:m.rel_team_b_id.short_name},score:i?{innings:i.ordinal,runs:i.runs,wickets:i.wickets,legalBalls:i.legal_balls,overs:`${Math.floor(i.legal_balls/6)}.${i.legal_balls%6}`,runRate:i.legal_balls?Math.round(i.runs*6/i.legal_balls*100)/100:0,target:i.target}:null,nextPrediction:m.rel_prediction_over_id?{innings:m.rel_prediction_over_id.rel_innings_id.ordinal,inningsNo:m.rel_prediction_over_id.rel_innings_id.innings_no,over:m.rel_prediction_over_id.over_no,status:m.rel_prediction_over_id.status}:null};},{isolationLevel:'RepeatableRead'});if(!result)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');res.json(result)}catch(e){next(e)}});
  app.get('/api/matches/:id/balls',async(req,res,next)=>{try{const commentaryEnabled=await aiEnabledSafe('commentary');const raw=req.query.since??'0';if(typeof raw!=='string'||!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))return fail(res,400,'INVALID_CURSOR','since must be a non-negative safe integer.');const since=BigInt(raw);const m=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});if(!m)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');const balls=await db.ball.findMany({where:{match_id:req.params.id,seq:{gt:since}},orderBy:{seq:'asc'},include:{rel_over_id:{select:{over_no:true}},rel_innings_id:{select:{ordinal:true}},refs_commentary_ball_id:{select:{text:true,source:true,status:true}}}});const data=balls.map(b=>{if(b.seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer range');return {type:'ball',matchId:b.match_id,seq:Number(b.seq),innings:b.rel_innings_id.ordinal,over:b.rel_over_id.over_no,ball:b.ball_in_over,legal:b.legal,runs:b.bat_runs+b.extra_runs,batRuns:b.bat_runs,extras:b.extra_runs,extraType:b.extra_type,wicket:!!b.wicket_type,score:b.score_after,commentary:!commentaryEnabled&&b.refs_commentary_ball_id?.source==='AI'?{...b.refs_commentary_ball_id,text:factualCommentary(b),source:'FALLBACK'}:b.refs_commentary_ball_id}});res.json({balls:data})}catch(e){next(e)}});
  app.get('/api/matches/:id/scorecard',async(req,res,next)=>{try{const result=await getScorecard(db,req.params.id);if(!result)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');res.json(result)}catch(e){next(e)}});
  app.get('/api/matches/:id/commentary',async(req,res,next)=>{try{const commentaryEnabled=await aiEnabledSafe('commentary');const result=await db.$transaction(async tx=>{const match=await tx.match.findUnique({where:{id:req.params.id},select:{id:true,rel_current_innings_id:{select:{cycle_id:true}}}});if(!match)return null;const cycleId=match.rel_current_innings_id?.cycle_id;if(!cycleId)return [];return tx.ball.findMany({where:{match_id:req.params.id,rel_innings_id:{cycle_id:cycleId}},orderBy:{seq:'desc'},take:25,include:{rel_over_id:{select:{over_no:true}},rel_innings_id:{select:{innings_no:true,ordinal:true}},refs_commentary_ball_id:{select:{text:true,source:true,status:true}}}})},{isolationLevel:'RepeatableRead'});if(!result)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');res.json({commentary:result.map(b=>{if(b.seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Sequence exceeds safe JSON integer range');return {seq:Number(b.seq),innings:b.rel_innings_id.ordinal,inningsNo:b.rel_innings_id.innings_no,over:b.rel_over_id.over_no,ball:b.ball_in_over,legal:b.legal,batRuns:b.bat_runs,extras:b.extra_runs,wicket:!!b.wicket_type,text:!commentaryEnabled&&b.refs_commentary_ball_id?.source==='AI'?factualCommentary(b):b.refs_commentary_ball_id?.text||null,source:!commentaryEnabled&&b.refs_commentary_ball_id?.source==='AI'?'FALLBACK':b.refs_commentary_ball_id?.source||null,status:b.refs_commentary_ball_id?.status||'PENDING'}})})}catch(e){next(e)}});
  app.use('/api',(_req,res)=>fail(res,404,'NOT_FOUND','Endpoint not found'));
  app.use((err,_req,res,_next)=>{if(err.type==='entity.parse.failed')return fail(res,400,'INVALID_JSON','Invalid JSON body.');if(err.type==='entity.too.large')return fail(res,413,'TOO_LARGE','Request body too large.');if(err.type==='encoding.unsupported')return fail(res,415,'UNSUPPORTED_ENCODING','Compressed request bodies are not accepted.');console.error('API error:',err.message);return fail(res,500,'INTERNAL_ERROR','An unexpected error occurred.');});
  return app;
}
