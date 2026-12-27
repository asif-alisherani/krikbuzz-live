import jwt from 'jsonwebtoken';
import {z} from 'zod';

const keys=['simulator','commentary','ask','moderation','summary','outbox','push'];
const input=z.object({enabled:z.boolean(),expectedVersion:z.number().int().min(0).max(2147483646),reason:z.string().trim().min(5).max(200).refine(v=>!/[\u0000-\u001f\u007f]/.test(v))}).strict();
// Production or an unrecognised setting always selects the restrictive mode.
export function serviceMode({nodeEnv=process.env.NODE_ENV,configured=process.env.SERVICE_OPERATING_MODE}={}){
 return (nodeEnv==='development'||nodeEnv==='test')&&configured==='development'?'development':'competition';
}
export function registerServicePolicy(app,{db,requireAdmin,jwtSecret,authLimiter,mode}){
 app.get('/api/admin/service-policies',requireAdmin,async(_req,res)=>{
  res.set('Cache-Control','no-store');try{const policies=await db.servicePolicy.findMany({orderBy:{service_key:'asc'}});res.json({mode,appliedToWorkers:null,simulatorPauseSupported:mode==='development',policies:policies.map(p=>({service:p.service_key,desiredEnabled:p.desired_enabled,version:p.version,updatedAt:p.updated_at}))})}catch{return res.status(503).json({error:{code:'POLICY_UNAVAILABLE',message:'Service policies are unavailable.'}})}
 });
 app.get('/api/admin/service-policy-audit',requireAdmin,async(_req,res)=>{
  res.set('Cache-Control','no-store');try{const events=await db.servicePolicyAudit.findMany({orderBy:[{created_at:'desc'},{id:'desc'}],take:50});res.json({events:events.map(e=>({id:e.id,actorId:e.actor_id,service:e.service_key,action:e.action,outcome:e.outcome,requestedEnabled:e.requested_enabled,previousEnabled:e.previous_enabled,expectedVersion:e.expected_version,resultingVersion:e.resulting_version,reason:e.reason,createdAt:e.created_at}))})}catch{return res.status(503).json({error:{code:'AUDIT_UNAVAILABLE',message:'Service audit is unavailable.'}})}
 });
 // Authentication failures without a verified account are not recorded in this table.
 const change=async(req,res)=>{
  res.set('Cache-Control','no-store');const bearer=/^Bearer\s+(\S+)$/i.exec(req.get('authorization')||'');if(!bearer)return res.status(401).json({error:{code:'UNAUTHORIZED',message:'Sign in to continue.'}});
  let claims;try{claims=jwt.verify(bearer[1],jwtSecret,{algorithms:['HS256'],issuer:'krikbuzz-live',audience:'krikbuzz-client'});if(typeof claims.sub!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.sub))throw Error()}catch{return res.status(401).json({error:{code:'UNAUTHORIZED',message:'Invalid or expired session.'}})}
  let limit;try{limit=await authLimiter(`service-policy:${claims.sub}`)}catch{return res.status(503).json({error:{code:'POLICY_UNAVAILABLE',message:'Service policy changes are unavailable.'}})}
  const key=keys.includes(req.params.service)?req.params.service:'unknown',parsed=input.safeParse(req.body);
  try{
   const result=await db.$transaction(async tx=>{
    const users=await tx.$queryRaw`SELECT id, role, is_active FROM users WHERE id=${claims.sub}::uuid FOR UPDATE`;const actor=users[0];if(!actor)return {status:401,code:'UNAUTHORIZED',message:'Invalid or expired session.'};
    const audit=async(outcome,more={})=>tx.servicePolicyAudit.create({data:{actor_id:actor.id,service_key:key,action:'SET_DESIRED',outcome,...more}});
    if(!actor.is_active||actor.role!=='ADMIN'){await audit('DENIED_ROLE');return {status:403,code:'FORBIDDEN',message:'Administrator access required.'}}
    if(!limit.allowed){await audit('RATE_LIMITED');return {status:429,code:'RATE_LIMITED',message:'Too many service policy requests.',retryAfter:Math.max(1,Number(limit.retryAfter)||1)}}
    if(!parsed.success||key==='unknown'){await audit('INVALID_INPUT');return {status:400,code:'INVALID_INPUT',message:'Provide an allowed service, boolean enabled, current version and reason.'}}
    const {enabled,expectedVersion,reason}=parsed.data,details={requested_enabled:enabled,expected_version:expectedVersion,reason};
    if(mode!=='development'){await audit('DENIED_MODE',details);return {status:403,code:'MODE_RESTRICTED',message:'Policy changes are blocked in competition mode.'}}
    const rows=await tx.$queryRaw`SELECT service_key, desired_enabled, version FROM service_policies WHERE service_key=${key} FOR UPDATE`;const current=rows[0];if(!current)throw Error('Missing service policy');
    if(current.version!==expectedVersion){await audit('VERSION_CONFLICT',{...details,previous_enabled:current.desired_enabled,resulting_version:current.version});return {status:409,code:'VERSION_CONFLICT',message:'Policy changed. Refresh and retry.'}}
    const updated=await tx.servicePolicy.update({where:{service_key:key},data:{desired_enabled:enabled,version:{increment:1},updated_at:new Date(),updated_by:actor.id}});
    await audit('APPLIED',{...details,previous_enabled:current.desired_enabled,resulting_version:updated.version});
    return {status:200,body:{service:key,desiredEnabled:updated.desired_enabled,version:updated.version,appliedToWorkers:null,confirmation:'pending',workerEnforcement:['simulator','commentary','ask','moderation','summary'].includes(key)?'development-only':'not-implemented'}};
   });
   if(result.retryAfter)res.set('Retry-After',String(result.retryAfter));return result.status===200?res.json(result.body):res.status(result.status).json({error:{code:result.code,message:result.message}});
  }catch{return res.status(503).json({error:{code:'POLICY_UNAVAILABLE',message:'Service policy change could not be recorded.'}})}
 };
 app.put('/api/admin/service-policies/:service',change);
 for(const action of ['pause','resume'])app.post(`/api/admin/simulator/${action}`,(req,res)=>{req.params.service='simulator';const b=req.body;if(!b||typeof b!=='object'||Array.isArray(b)||Object.hasOwn(b,'enabled'))req.body={invalid:true};else req.body={...b,enabled:action==='resume'};return change(req,res)});
}
