import {probabilityModels} from './probability-context.js';
import {applyCalibration,applyCalibrationToResult,collectCalibrationPairs,expectedCalibrationError,fitPlatt,reliabilityBuckets} from './probability-calibration.js';
import {z} from 'zod';
import {Worker} from 'node:worker_threads';
const activeByKey=new Map(),cache=new Map();let running=0;const MAX_WORKERS=2,MAX_CACHE=16,TTL=15000;
function calculate(key,input){const cached=cache.get(key);if(cached&&Date.now()-cached.at<TTL)return Promise.resolve(cached.value);if(activeByKey.has(key)){const entry=activeByKey.get(key);if(entry.waiters>=64){const e=Error('Estimate capacity reached');e.code='BUSY';return Promise.reject(e)}entry.waiters++;return entry.promise.finally(()=>entry.waiters--)}if(running>=MAX_WORKERS){const e=Error('Estimate capacity reached');e.code='BUSY';return Promise.reject(e)}running++;
 const promise=new Promise((resolve,reject)=>{let settled=false;const worker=new Worker(new URL('./probability-worker.js',import.meta.url),{workerData:input});const timeout=setTimeout(()=>finish(Error('Estimate timed out')),5000);timeout.unref();function finish(error,result){if(settled)return;settled=true;clearTimeout(timeout);void worker.terminate();error?reject(error):resolve(result)}worker.once('message',m=>m.error?finish(Error(m.error)):finish(null,m.result));worker.once('error',e=>finish(e));worker.once('exit',code=>{if(!settled)finish(Error(`Estimate worker exited (${code})`))})}).then(value=>{cache.set(key,{at:Date.now(),value});while(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value);return value}).finally(()=>{running--;activeByKey.delete(key)});activeByKey.set(key,{promise,waiters:1});return promise;
}
/** Separate optional endpoint; does not change official live or websocket payloads. */
export function registerWinProbability(app,{db,fail,requireAdmin=null,authLimiter=null,enabled=process.env.WIN_PROBABILITY_ENABLED!=='false'}){
 if(requireAdmin){
  const calibrateLimit=async(req,res,next)=>{if(typeof authLimiter!=='function')return next();try{const out=await authLimiter(`admin-action:${req.admin.id}`);if(!out.allowed){res.set('Retry-After',String(out.retryAfter));return fail(res,429,'RATE_LIMITED','Too many admin actions. Try again later.')}next()}catch{return fail(res,503,'CALIBRATION_UNAVAILABLE','Calibration is temporarily unavailable.')}};
  app.get('/api/admin/win-probability/calibration',requireAdmin,async(_req,res,next)=>{try{
   res.set('Cache-Control','no-store');
   const row=typeof db.winProbabilityCalibration?.findFirst==='function'?await db.winProbabilityCalibration.findFirst({orderBy:{created_at:'desc'}}):null;
   if(!row)return res.json({calibration:null});
   res.json({calibration:{id:row.id,a:row.a,b:row.b,sampleSize:row.sample_size,createdAt:row.created_at},buckets:row.buckets??[]});
  }catch(e){next(e)}});
  app.post('/api/admin/win-probability/calibrate',requireAdmin,calibrateLimit,async(req,res,next)=>{try{
   const parsed=z.object({maxCycles:z.number().int().min(1).max(200).optional()}).strict().safeParse(req.body??{});
   if(!parsed.success)return fail(res,400,'INVALID_INPUT','Provide valid calibration options.');
   const {pairs,cyclesExamined}=await collectCalibrationPairs(db,{maxCycles:parsed.data.maxCycles??50});
   const fit=fitPlatt(pairs);
   if(!fit)return fail(res,422,'CALIBRATION_DATA_INSUFFICIENT','Win probability calibration needs at least 30 checkpoints with both outcomes.');
   const buckets=reliabilityBuckets(pairs);
   const eceBefore=expectedCalibrationError(pairs);
   const eceAfter=expectedCalibrationError(pairs.map(({p,y})=>({p:applyCalibration(p,fit),y})));
   const row=await db.winProbabilityCalibration.create({data:{a:fit.a,b:fit.b,sample_size:fit.sampleSize,buckets}});
   res.json({calibration:{id:row.id,a:row.a,b:row.b,sampleSize:row.sample_size,createdAt:row.created_at},cyclesExamined,expectedCalibrationErrorBefore:eceBefore,expectedCalibrationErrorAfter:eceAfter,buckets});
  }catch(e){next(e)}});
 }
 app.get('/api/matches/:id/win-probability',async(req,res,next)=>{try{
  if(!enabled){
   res.set('Cache-Control','no-store');
   const match=await db.match.findUnique({where:{id:req.params.id},select:{id:true}});
   if(!match)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');
   return res.json({available:false,reason:'Win probability is disabled on this deployment.'});
  }
  const state=await db.$transaction(async tx=>{
   const match=await tx.match.findUnique({where:{id:req.params.id},select:{last_seq:true,current_innings_id:true}});if(!match)return null;if(match.last_seq>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Unsafe match sequence');
   if(!match.current_innings_id)return {available:false,reason:'No live innings is available.'};
   const inning=await tx.innings.findUniqueOrThrow({where:{id:match.current_innings_id},include:{rel_cycle_id:true}}),cycle=inning.rel_cycle_id;
   if(cycle.status!=='LIVE'||inning.status!=='LIVE'||cycle.overs_limit<1||cycle.overs_limit>5)return {available:false,reason:'This estimate supports live matches of up to five overs.'};
   const [first,fixture,lineups,teams]=await Promise.all([tx.innings.findFirst({where:{cycle_id:cycle.id,innings_no:1},select:{batting_team_id:true,bowling_team_id:true}}),tx.matchFixtureDetail.findUnique({where:{cycle_id:cycle.id}}),tx.matchLineup.findMany({where:{cycle_id:cycle.id}}),tx.matchCycleTeam.findMany({where:{cycle_id:cycle.id}})]);
   if(!first||inning.innings_no===2&&(!Number.isInteger(inning.target)||inning.target<1))return {available:false,reason:'The match context is incomplete.'};
   const teamIds=[first.batting_team_id,first.bowling_team_id],liveTeams=await tx.team.findMany({where:{id:{in:teamIds}},select:{id:true,name:true,short_name:true}});
   const names=teamIds.map(id=>{const s=teams.find(t=>t.team_id===id),t=liveTeams.find(t=>t.id===id);return {id,name:s?.team_name_snapshot??t?.name??'Team',shortName:s?.short_name_snapshot??t?.short_name??''}});
   const models=probabilityModels(fixture,lineups,teamIds);if(!models)return {available:false,reason:'Saved lineup details are incomplete.'};const {firstModel,secondModel,modelKind}=models;
   const seq=Number(match.last_seq),input={inningsNo:inning.innings_no,runs:inning.runs,wickets:inning.wickets,legalBalls:inning.legal_balls,oversLimit:cycle.overs_limit,target:inning.target,firstModel,secondModel,seed:`${cycle.id}:${seq}`};return {available:true,matchId:req.params.id,cycle:cycle.cycle_no,seq,teams:names,modelKind,input};
  },{isolationLevel:'RepeatableRead'});
  res.set('Cache-Control','no-store');if(!state)return fail(res,404,'MATCH_NOT_FOUND','Match not found.');if(!state.available)return res.json(state);
  let result;try{result=await calculate(`${state.matchId}:${state.cycle}:${state.seq}`,state.input)}catch(e){if(e.code==='BUSY'){res.set('Retry-After','2');return fail(res,503,'ESTIMATE_BUSY','The simulation estimate is busy. Try again shortly.')}throw e}
  const {input,...payload}=state;
  let calibration=null;
  try{calibration=typeof db.winProbabilityCalibration?.findFirst==='function'?await db.winProbabilityCalibration.findFirst({orderBy:{created_at:'desc'},select:{a:true,b:true,sample_size:true}}):null}catch{calibration=null}
  const finalResult=calibration?applyCalibrationToResult(result,calibration):result;
  res.json({...payload,...finalResult,...(calibration?{calibration:{applied:true,sampleSize:calibration.sample_size}}:{}),method:'experimental-monte-carlo',note:'Approximate simulated outcomes, not real-world odds. Player and bowling rotations are simplified.'});
 }catch(e){next(e)}});
}
