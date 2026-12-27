import {createClient} from 'redis';
import {serviceMode} from './service-policy.js';
const allowed={simulator:'SIMULATOR_TICK_FAILED',outbox:'OUTBOX_BATCH_FAILED','ai-worker':'AI_BATCH_FAILED',push:'PUSH_BATCH_FAILED',retention:'RETENTION_BATCH_FAILED'};
const prefix=()=>process.env.SERVICE_HEARTBEAT_PREFIX||'krikbuzz:service-health';
export const heartbeatKey=service=>`${prefix()}:${service}`;
/** Best effort, never blocks a worker. A shared key represents the latest reporting instance only. */
export function createHeartbeatReporter(service,{client,now=()=>Date.now(),throttleMs=2000,ttlSeconds=60,ownClient=false}={}){
 if(!allowed[service])throw Error('Unsupported heartbeat service');let last=0,inflight=false,closed=false,lastError=null;
 function report(failed=false,details=null){if(closed)return;if(failed)lastError={code:allowed[service],at:new Date(now()).toISOString()};const t=now();if(!client?.isReady||inflight||t-last<throttleMs)return;last=t;inflight=true;const simulator=service==='simulator'&&details&&['paused','active'].includes(details.simulatorState)&&['development','competition'].includes(details.mode)&&(details.policyVersion===null||Number.isSafeInteger(details.policyVersion)&&details.policyVersion>=0)?{state:details.simulatorState,policyVersion:details.policyVersion,mode:details.mode}:undefined;const payload=JSON.stringify({service,mode:serviceMode(),updatedAt:new Date(t).toISOString(),result:failed?'error':'ok',lastError,simulator});try{Promise.resolve(client.set(heartbeatKey(service),payload,{EX:ttlSeconds})).catch(()=>{}).finally(()=>{inflight=false})}catch{inflight=false}}
 return {success:details=>report(false,details),failure:()=>report(true),close:()=>{closed=true;if(ownClient&&client?.isOpen){try{client.disconnect().catch(()=>{})}catch{}}}};
}
/** Optional isolated Redis connection: startup and application work never wait for monitoring. */
export function connectHeartbeatReporter(service){
 const client=createClient({url:process.env.REDIS_URL||'redis://localhost:6379',disableOfflineQueue:true});client.on('error',()=>{});void client.connect().catch(()=>{});return createHeartbeatReporter(service,{client,ownClient:true});
}
export async function readWorkerHeartbeat(redis,service,{now=Date.now(),freshMs=15000,maximumAgeMs=60000}={}){
 if(!allowed[service]||!redis?.isReady)return null;
 const raw=await redis.get(heartbeatKey(service));if(!raw||raw.length>1024)return null;let data;try{data=JSON.parse(raw)}catch{return null}
 const t=Date.parse(data.updatedAt),age=now-t;if(data.service!==service||!Number.isFinite(t)||age < -5000||age>maximumAgeMs||!['ok','error'].includes(data.result))return null;
 const error=data.lastError?.code===allowed[service]&&!Number.isNaN(Date.parse(data.lastError?.at))?{code:data.lastError.code,at:data.lastError.at}:null;
 const sim=service==='simulator'&&['paused','active'].includes(data.simulator?.state)&&['development','competition'].includes(data.simulator?.mode)&&(data.simulator?.policyVersion===null||Number.isSafeInteger(data.simulator?.policyVersion)&&data.simulator.policyVersion>=0)?data.simulator:null;return {state:age>freshMs?'stale':data.result==='error'?'degraded':'observed',lastHeartbeat:data.updatedAt,lastError:error,mode:['development','competition'].includes(data.mode)?data.mode:null,simulator:sim?{state:sim.state,policyVersion:sim.policyVersion,mode:sim.mode}:null};
}
