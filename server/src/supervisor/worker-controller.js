/**
 * Local, opt-in process-control primitive. Not a network service and not an
 * authorization boundary: callers must authenticate, authorize, audit, and
 * fence commands before use. Never run alongside independently managed copies.
 */
import {spawn as nodeSpawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const entries=Object.freeze({
 simulator:'server/src/simulator/index.js',
 outbox:'server/src/outbox/index.js',
 ai:'server/src/ai/worker.js',
 push:'server/src/push/worker.js'
});
export const supervisedWorkers=Object.freeze(Object.keys(entries));
const common=['NODE_ENV','SERVICE_OPERATING_MODE','DATABASE_URL','REDIS_URL','SERVICE_HEARTBEAT_PREFIX','TZ'];
const workerEnv=Object.freeze({
 simulator:['SIM_MATCH_ID','SIM_REDIS_PREFIX','DEMO_TICK_MS','FICTIONAL_FIXTURES_ENABLED','VISUAL_SIMULATION_ENABLED','MATCH_SUMMARY_AI_ENABLED','MATCH_SUMMARY_AI_QUOTA_CONFIRMED','MATCH_SUMMARY_DAILY_LIMIT','AI_MODEL','AICREDITS_MODEL','GEMINI_MODEL'],
 outbox:[],
 ai:['AI_PROVIDER','AI_MODEL','AICREDITS_API_KEY','AICREDITS_MODEL','AICREDITS_BASE_URL','GEMINI_API_KEY','GEMINI_MODEL','MATCH_SUMMARY_AI_ENABLED','MATCH_SUMMARY_AI_QUOTA_CONFIRMED','MATCH_SUMMARY_DAILY_LIMIT'],
 push:['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT']
});
function sanitizedEnv(worker){const env={DOTENV_CONFIG_PATH:'/dev/null',WORKER_COORDINATION:'required'};for(const key of [...common,...workerEnv[worker]])if(typeof process.env[key]==='string')env[key]=process.env[key];if(typeof process.env.WORKER_DATABASE_URL==='string'&&process.env.WORKER_DATABASE_URL)env.DATABASE_URL=process.env.WORKER_DATABASE_URL;return env}


export class WorkerController {
 #spawn; #children=new Map(); #busy=new Set(); #closed=false; #timeout; #startTimeout;
 constructor({nodeEnv,mode,explicitOptIn,spawn=nodeSpawn,stopTimeoutMs=15000,startTimeoutMs=12000}={}) {
  if(!['development','test','production'].includes(nodeEnv)||!['development','competition'].includes(mode)||explicitOptIn!==true)throw Error('Worker supervisor disabled');
  if(!Number.isSafeInteger(stopTimeoutMs)||stopTimeoutMs<1||stopTimeoutMs>120000||!Number.isSafeInteger(startTimeoutMs)||startTimeoutMs<1||startTimeoutMs>120000)throw Error('Invalid supervisor timeout');
  this.#spawn=spawn;this.#timeout=stopTimeoutMs;this.#startTimeout=startTimeoutMs;
 }
 state(worker){this.#validate(worker);return this.#children.has(worker)?'managed':'not-managed'}
 #validate(worker){if(typeof worker!=='string'||!Object.hasOwn(entries,worker))throw Error('Worker not allowed')}
 async action(worker,action){
  this.#validate(worker);if(!['start','stop','restart'].includes(action))throw Error('Action not allowed');
  if(this.#closed)throw Error('Supervisor closing');if(this.#busy.has(worker))throw Error('Worker operation in progress');
  this.#busy.add(worker);
  try {
   if(action==='start')return await this.#start(worker);
   if(action==='stop')return await this.#stop(worker);
   await this.#stop(worker);return await this.#start(worker);
  } finally {this.#busy.delete(worker)}
 }
 async #start(worker){
  if(this.#children.has(worker))throw Error('Worker already managed');
  // No shell, command strings, paths, arguments, environment overrides or PID supplied by caller.
  const child=this.#spawn(process.execPath,[resolve(root,entries[worker])],{cwd:root,env:sanitizedEnv(worker),shell:false,stdio:['ignore','inherit','inherit','ipc']});
  const record={child,exit:new Promise(resolveExit=>{child.once('exit',(code,signal)=>resolveExit({code,signal}))})};
  // A spawned PID is not enough: wait for this exact child's lock-acquisition handshake.
  const ready=new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);child.removeListener('message',onMessage);child.removeListener('exit',onFailure);child.removeListener('error',onFailure);resolve(value)};const onMessage=msg=>{if(msg?.type==='worker-lock-acquired'&&msg.worker===worker)finish(true)};const onFailure=()=>finish(false);const timer=setTimeout(()=>finish(false),this.#startTimeout);child.on('message',onMessage);child.once('exit',onFailure);child.once('error',onFailure)});
  // An error after successful spawn (for example, a failed signal) is not proof of exit.
  child.on('error',()=>{});
  this.#children.set(worker,record);
  void record.exit.then(()=>{if(this.#children.get(worker)===record)this.#children.delete(worker)});
  try {await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail)})} catch(e) {if(this.#children.get(worker)===record)this.#children.delete(worker);throw e}
  if(!await ready||this.#children.get(worker)!==record)throw Error('Worker start not confirmed');
  return {worker,action:'start',result:'lock-acquired',health:'unknown'};
 }
 async #stop(worker){
  const record=this.#children.get(worker);if(!record)throw Error('Worker not managed');
  if(!record.child.kill('SIGTERM'))throw Error('Unable to signal worker');
  let timer;const timeout=new Promise(resolveTimeout=>{timer=setTimeout(()=>resolveTimeout(null),this.#timeout)});
  try {const result=await Promise.race([record.exit,timeout]);if(!result)throw Error('Graceful stop timed out; worker state unknown');}
  finally {clearTimeout(timer)}
  return {worker,action:'stop',result:'exited',health:'unknown'};
 }
 /** Does not kill children: an external lifecycle owner must explicitly drain them. */
 close(){this.#closed=true}
}
