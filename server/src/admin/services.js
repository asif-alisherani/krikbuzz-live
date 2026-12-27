import {readWorkerHeartbeat} from './heartbeat.js';
const queueTypes={outbox:['BALL_COMMITTED','CHAT_CREATED','COMMENTARY_READY'],'ai-worker':['COMMENTARY_REQUESTED','MATCH_SUMMARY_REQUESTED'],push:['PUSH_WICKET_REQUESTED','PUSH_RESULT_REQUESTED','PUSH_PREDICTION_REQUESTED']};
/** All metrics are bounded observations, never a command or proof of end-to-end delivery. */
export function registerServiceMonitoring(app,{db,redis,requireAdmin,simulatorManager,hubHealth,mode}){
 app.get('/api/admin/services',requireAdmin,async(_req,res)=>{
  res.set('Cache-Control','no-store');
  const services=[
   {id:'simulator',name:'Match Simulator',state:'unknown',detail:'No recent heartbeat; process state is unknown.'},
   {id:'ai-worker',name:'AI Commentary Worker',state:'unknown',detail:'No recent heartbeat; process state is unknown.'},
   {id:'ask',name:'Ask the Match',state:'unknown',detail:'Provider health not tested.'},
   {id:'moderation',name:'AI Chat Moderation',state:'unknown',detail:'Provider health not tested.'},
   {id:'summary',name:'AI Match Summary',state:'unknown',detail:'Provider health not tested.'},
   {id:'outbox',name:'Outbox Worker',state:'unknown',detail:'No recent heartbeat; process state is unknown.'},
   {id:'push',name:'Push Notifications',state:'unknown',detail:'No recent heartbeat; process state is unknown.'},
   {id:'websocket',name:'WebSocket Server',state:'unknown',detail:'Hub health unavailable.'},
   {id:'redis',name:'Redis',state:'unknown',detail:'Not checked.'},
   {id:'postgres',name:'PostgreSQL',state:'unknown',detail:'Not checked.'},
   {id:'api',name:'Backend API',state:'healthy',detail:'This API request was served.'}
  ],byId=Object.fromEntries(services.map(s=>[s.id,s]));let match=null,simulatorPolicy=null;
  await Promise.all([
   (async()=>{try{await db.$queryRaw`SELECT 1`;Object.assign(byId.postgres,{state:'healthy',detail:'Database query succeeded.'})}catch{Object.assign(byId.postgres,{state:'unavailable',detail:'Database query failed.'})}})(),
   (async()=>{try{if(!redis?.isReady)throw Error();await redis.ping();Object.assign(byId.redis,{state:'healthy',detail:'Redis ping succeeded.'})}catch{Object.assign(byId.redis,{state:'unavailable',detail:'Redis ping unavailable.'})}})(),
   ...['simulator','outbox','ai-worker','push'].map(id=>(async()=>{try{let h=await readWorkerHeartbeat(redis,id);if(!h&&id==='simulator'&&simulatorManager){const legacy=await simulatorManager.status('demo');const age=Date.now()-Date.parse(legacy?.lastHeartbeat);if(legacy?.running&&Number.isFinite(age)&&age>=-5000&&age<=15000)h={state:'observed',lastHeartbeat:legacy.lastHeartbeat,lastError:null}}if(h)Object.assign(byId[id],h,{detail:h.state==='stale'?'Last reporting worker is stale; process state is unknown.':h.state==='degraded'?'A worker reported a batch error.':'A worker recently reported loop progress; end-to-end health is not proven.'})}catch{/* unavailable or malformed heartbeat remains unknown */}})()),
   (async()=>{try{simulatorPolicy=await db.servicePolicy.findUnique({where:{service_key:'simulator'},select:{desired_enabled:true,version:true}})}catch{}})(),
   (async()=>{try{const h=hubHealth?.();if(h)Object.assign(byId.websocket,{state:h.attached&&h.subscriberReady?'observed':'degraded',detail:h.attached&&h.subscriberReady?'Hub attached and Redis subscriber ready; delivery not tested.':'Hub or Redis subscriber is not ready.'})}catch{}})(),
   ...Object.entries(queueTypes).map(([id,types])=>(async()=>{try{const rows=await db.outboxEvent.findMany({where:{event_type:{in:types},dispatched_at:null},orderBy:{created_at:'asc'},take:101,select:{created_at:true,last_error_code:true}});byId[id].queue={pendingSample:Math.min(rows.length,100),atLeast:rows.length>100,oldestAt:rows[0]?.created_at??null,errorsInSample:rows.slice(0,100).filter(r=>!!r.last_error_code).length}}catch{byId[id].queue=null}})()),
   (async()=>{try{const m=await db.match.findUnique({where:{id:'demo'},select:{status:true,last_seq:true,rel_current_innings_id:{select:{rel_cycle_id:{select:{cycle_no:true}}}}}});const balls=await db.ball.findMany({where:{match_id:'demo'},orderBy:{seq:'desc'},take:2,select:{created_at:true}});if(m){const seq=Number(m.last_seq),interval=balls.length>=2?balls[0].created_at.getTime()-balls[1].created_at.getTime():null;match={status:m.status,lastSeq:Number.isSafeInteger(seq)?seq:null,number:m.rel_current_innings_id?.rel_cycle_id?.cycle_no??null,lastDeliveryAt:balls[0]?.created_at??null,lastIntervalMs:interval!==null&&interval>=0?interval:null}}}catch{/* optional match telemetry remains unavailable */}})()
  ]);
  const sim=byId.simulator,report=sim.simulator;
  sim.control={mode,desired:simulatorPolicy?(simulatorPolicy.desired_enabled===false?'paused':'active'):'unknown',policyVersion:simulatorPolicy?.version??null,observed:'unknown',observedVersion:report?.policyVersion??null};
  if(sim.state==='observed'&&report?.mode===mode){if(mode==='development'&&simulatorPolicy&&report.policyVersion===simulatorPolicy.version&&report.state===sim.control.desired)sim.control.observed=report.state;else if(mode==='competition'&&report.state==='active')sim.control.observed='active'}
  return res.json({checkedAt:new Date().toISOString(),readOnly:true,services,match});
 });
}
