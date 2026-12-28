import {assertSameDatabase} from './supervisor/database-target.js';
import {recoverSupervisor} from './supervisor/recovery.js';
import {serviceMode} from './admin/service-policy.js';
import {readSupervisorCapability,supervisorClientGate} from './supervisor/settings.js';
import {sendSupervisorRequest} from './supervisor/local-transport.js';
import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {createClient} from 'redis';
import {createApp} from './app.js';
import {attachHub} from './realtime/hub.js';
import {createServer} from 'node:http';
import {createGeminiModerator} from './ai/moderation.js';
import {createChatLimiter} from './ai/chat-limiter.js';
import {createAIJsonFromEnv} from './ai/provider.js';
import {createProviderBudget} from './ai/provider-budget.js';
import {createAskClassifier} from './ai/ask.js';
import {createAskLimiter} from './ai/ask-limiter.js';
import {createSimulatorManager} from './simulator/manager.js';
import {createMailer} from './auth/mailer.js';
const secret=process.env.JWT_SECRET;if(!secret||secret.length<32||secret==='replace-with-a-random-secret-at-least-32-characters')throw new Error('JWT_SECRET must be a unique random value of at least 32 characters');
const db=new PrismaClient(process.env.NODE_ENV==='production'?{transactionOptions:{maxWait:8000,timeout:15000}}:{});const redis=createClient({url:process.env.REDIS_URL||'redis://localhost:6379'});redis.on('error',e=>console.error('Redis error:',e.message));await redis.connect();
const limiterScript=`local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('TTL',KEYS[1])}`;
const authLimiter=async ip=>{const [count,ttl]=await redis.eval(limiterScript,{keys:[`auth:ip:${ip}`],arguments:['600']});return {allowed:count<=20,retryAfter:Math.max(1,ttl)};};
const reactionReadLimiter=async key=>{const [count,ttl]=await redis.eval(limiterScript,{keys:[`reaction-read:${key}`],arguments:['60']});return {allowed:count<=120,retryAfter:Math.max(1,ttl)}};
const predictionLimiter=async userId=>{const [count,ttl]=await redis.eval(limiterScript,{keys:[`prediction:${userId}`],arguments:['600']});return {allowed:count<=30,retryAfter:Math.max(1,ttl)}};
let supervisorClient,supervisorRecovery;
if(process.env.SUPERVISOR_CLIENT_ENABLED==='true'){
 const supervisorGate=supervisorClientGate(process.env,serviceMode());if(!supervisorGate.enabled)throw Error(`Supervisor API is disabled (${supervisorGate.reason}); explicit opt-in acknowledgements are required`);if(supervisorGate.mode==='competition')console.warn('[supervisor] production same-UID supervisor enabled by explicit acknowledgement - protect the capability file and socket directory, and run only coordinated workers');
 const capability=await readSupervisorCapability(process.env.SUPERVISOR_CAPABILITY_FILE),socketPath=process.env.SUPERVISOR_SOCKET_PATH,nodeEnv=process.env.NODE_ENV;
 supervisorClient=(requestId,ownerId)=>sendSupervisorRequest({socketPath,secret:capability,nodeEnv,mode:supervisorGate.mode,requestId,ownerId,timeoutMs:20000});
 if(process.env.SUPERVISOR_RECOVERY_ENABLED==='true'){const recoveryUrl=process.env.SUPERVISOR_RECOVERY_DATABASE_URL||process.env.DATABASE_URL;await assertSameDatabase(process.env.DATABASE_URL,recoveryUrl);supervisorRecovery=({actorId,reason})=>recoverSupervisor({connectionString:recoveryUrl,actorId,reason,nodeEnv,mode:supervisorGate.mode,allWorkersCoordinated:true})}
}
// Avoid the legacy API-owned simulator spawning beside the separate supervisor.
const simulatorManager=supervisorClient||process.env.NODE_ENV==='production'?null:createSimulatorManager({redis});
const aiBudget=createProviderBudget(redis);
const aiGenerate=createAIJsonFromEnv(process.env,{budget:aiBudget,category:'interactive',timeoutMs:10000});
let hub;const app=createApp({db,redis,simulatorManager,supervisorClient,supervisorRecovery,hubHealth:()=>hub?.health(),pushPublicKey:process.env.VAPID_PUBLIC_KEY,mailer:createMailer(),jwtSecret:secret,origin:process.env.CORS_ALLOWED_ORIGINS?process.env.CORS_ALLOWED_ORIGINS.split(',').map(s=>s.trim()).filter(Boolean):process.env.APP_ORIGIN||'http://localhost:5173',authLimiter,reactionReadLimiter,chatLimiter:createChatLimiter(redis),moderateChat:createGeminiModerator({generateJson:aiGenerate}),askLimiter:createAskLimiter(redis),predictionLimiter,classifyQuestion:createAskClassifier(aiGenerate)});const proxyHops=Number(process.env.TRUST_PROXY_HOPS||'0');if(!Number.isSafeInteger(proxyHops)||proxyHops<0||proxyHops>5)throw Error('TRUST_PROXY_HOPS must be an integer between 0 and 5');if(proxyHops)app.set('trust proxy',proxyHops);const server=createServer(app);const origins=(process.env.WS_ALLOWED_ORIGINS||process.env.APP_ORIGIN||'http://localhost:5173').split(',').map(s=>s.trim()).filter(Boolean);hub=await attachHub({server,db,redis,allowedOrigins:origins});server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log(`API and WebSocket hub listening on ${server.address().port}`));
async function shutdown(){void (simulatorManager?.close()??Promise.resolve()).then(()=>hub.close()).then(()=>server.close(async()=>{await db.$disconnect();await redis.quit();process.exit(0)}));setTimeout(()=>process.exit(1),20000).unref();}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
