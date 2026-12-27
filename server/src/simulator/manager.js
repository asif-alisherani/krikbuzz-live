import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const entry=fileURLToPath(new URL('./index.js',import.meta.url));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Check a short-lived worker heartbeat, starting at most one local worker per request burst. */
export function createSimulatorManager({redis,prefix=process.env.SIM_REDIS_PREFIX||'krikbuzz:sim',spawnWorker,waitMs=5000,shutdownWaitMs=15000}={}){
 if(!redis)throw Error('Redis is required for simulator management');if(!Number.isSafeInteger(shutdownWaitMs)||shutdownWaitMs<1||shutdownWaitMs>60000)throw Error('Invalid simulator shutdown wait');const launch=spawnWorker||((matchId)=>spawn(process.execPath,[entry],{env:{...process.env,SIM_MATCH_ID:matchId},stdio:'inherit'}));const pending=new Map(),children=new Set();let closing=false;
 async function status(matchId){if(!redis.isReady)throw Error('Redis unavailable');const value=await redis.get(`${prefix}:heartbeat:${matchId}`);if(!value)return {running:false};try{const h=JSON.parse(value);if(h.matchId!==matchId||h.status!=='running'||typeof h.updatedAt!=='string')return {running:false};return {running:true,lastHeartbeat:h.updatedAt}}catch{return {running:false}}}
 async function ensure(matchId){if(closing)throw Error('Simulator manager is stopping');const existing=await status(matchId);if(existing.running)return existing;if(pending.has(matchId))return pending.get(matchId);const task=(async()=>{const child=launch(matchId);children.add(child);let exited=false;child.once('exit',()=>{exited=true;children.delete(child)});child.once('error',()=>{exited=true;children.delete(child)});const deadline=Date.now()+waitMs;while(Date.now()<deadline&&!exited){await delay(100);const observed=await status(matchId);if(observed.running)return observed}const final=await status(matchId);if(final.running)return final;throw Error('Simulator did not become healthy')})();pending.set(matchId,task);try{return await task}finally{pending.delete(matchId)}}
 async function close(){closing=true;const waits=[...children].map(child=>new Promise(resolve=>{if(child.exitCode!==null)return resolve();const timer=setTimeout(()=>{child.kill('SIGKILL');resolve()},shutdownWaitMs);timer.unref();child.once('exit',()=>{clearTimeout(timer);resolve()});child.kill('SIGTERM')}));await Promise.all(waits);children.clear()}
 return {status,ensure,close};
}
