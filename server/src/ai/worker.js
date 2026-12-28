import {acquireWorkerLock} from '../supervisor/worker-lock.js';
import {serviceMode} from '../admin/service-policy.js';
import {connectHeartbeatReporter} from '../admin/heartbeat.js';
import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {createAIJsonFromEnv,resolveAiConfig} from './provider.js';
import {createClient} from 'redis';
import {createProviderBudget} from './provider-budget.js';
import {createCommentaryGenerator,createBatchedCommentaryGenerator,createCompactBatchedCommentaryGenerator} from './commentary.js';
import {processCommentaryBatch} from './commentary-worker.js';
import {createMatchSummaryGenerator} from './match-summary.js';
import {processMatchSummary} from './match-summary-worker.js';
import {processInningsSummaryBatch} from './innings-summary-worker.js';

if(!process.env.GEMINI_API_KEY&&!process.env.AICREDITS_API_KEY&&!process.env.AI_API_KEY)throw Error('AICREDITS_API_KEY or GEMINI_API_KEY is required to start the AI worker');
await acquireWorkerLock('ai');
const db=new PrismaClient(process.env.NODE_ENV==='production'?{transactionOptions:{maxWait:8000,timeout:15000}}:{}),policyMode=serviceMode();
const redis=createClient({url:process.env.REDIS_URL||'redis://localhost:6379',disableOfflineQueue:true});redis.on('error',()=>{});await redis.connect();
const budget=createProviderBudget(redis);
const maxAttempts=Number(process.env.AI_COMMENTARY_MAX_ATTEMPTS||8);if(!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>100)throw Error('Invalid AI_COMMENTARY_MAX_ATTEMPTS');
const concurrency=Math.min(10,Math.max(1,Number(process.env.COMMENTARY_CONCURRENCY||3)||3));
const backgroundGenerate=createAIJsonFromEnv(process.env,{budget,category:'background',timeoutMs:10000});
const generate=createCommentaryGenerator(backgroundGenerate);
const batchSize=Number(process.env.COMMENTARY_BATCH_SIZE||1),batchWaitMs=Number(process.env.COMMENTARY_BATCH_WAIT_MS||12500);
if(!Number.isInteger(batchSize)||batchSize<1||batchSize>10||!Number.isInteger(batchWaitMs)||batchWaitMs<0||batchWaitMs>18000)throw Error('Invalid commentary batching configuration');
const generateBatch=batchSize>1?(resolveAiConfig().provider==='aicredits'?createCompactBatchedCommentaryGenerator(backgroundGenerate):createBatchedCommentaryGenerator(backgroundGenerate)):null;
const summaryEnabled=process.env.MATCH_SUMMARY_AI_ENABLED==='true'&&process.env.MATCH_SUMMARY_AI_QUOTA_CONFIRMED==='true'&&!!(process.env.AI_MODEL||process.env.AICREDITS_MODEL||process.env.GEMINI_MODEL)&&/^([1-9]\d{0,2}|1000)$/.test(process.env.MATCH_SUMMARY_DAILY_LIMIT||'');
const summaryGenerate=summaryEnabled?createMatchSummaryGenerator(backgroundGenerate):null;
const summaryLimit=summaryEnabled?Number(process.env.MATCH_SUMMARY_DAILY_LIMIT):0;
const monitor=connectHeartbeatReporter('ai-worker');
let stopping=false,timer,inFlight=null,deferredUntil=0;
console.log('AI commentary worker started');
function schedule(ms){if(!stopping)timer=setTimeout(loop,ms)}
async function loop(){
 if(stopping)return;
 if(deferredUntil>Date.now()){monitor.success();schedule(Math.min(5000,deferredUntil-Date.now()));return}
 inFlight=(async()=>{const summary=summaryEnabled?await processMatchSummary(db,summaryGenerate,{dailyLimit:summaryLimit,policyMode}):0;if(summary)return summary;const inningsSummary=summaryEnabled?await processInningsSummaryBatch(db,backgroundGenerate,{policyMode,onDeferred:ms=>{deferredUntil=Math.max(deferredUntil,Date.now()+ms)}}):0;return inningsSummary||await processCommentaryBatch(db,generate,{policyMode,maxAttempts,leaseSeconds:90,concurrency:generateBatch?batchSize:concurrency,generateBatch,batchWaitMs:generateBatch?batchWaitMs:0,onDeferred:ms=>{deferredUntil=Math.max(deferredUntil,Date.now()+ms)}})})();
 try{const count=await inFlight;monitor.success();schedule(count?0:300)}
 catch(e){monitor.failure();console.error('Commentary worker failed:',e.message);schedule(2000)}
 finally{inFlight=null}
}
async function stop(){
 if(stopping)return;
 stopping=true;monitor.close();clearTimeout(timer);
 // Let the currently leased job commit or release its lease before disconnecting.
 // Force exit if a database operation hangs; lease expiration permits recovery.
 const deadline=setTimeout(()=>process.exit(1),15000);deadline.unref();
 try{if(inFlight)await inFlight.catch(()=>{});await db.$disconnect();if(redis.isOpen)await redis.quit().catch(()=>{});clearTimeout(deadline);process.exit(0)}
 catch(e){console.error('Commentary shutdown failed:',e.message);process.exit(1)}
}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());void loop();
