import {acquireWorkerLock} from '../supervisor/worker-lock.js';
import {connectHeartbeatReporter} from '../admin/heartbeat.js';
import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import webpush from 'web-push';
import {expandPushEvent,deliverPush} from './worker-core.js';
const {VAPID_PUBLIC_KEY:pub,VAPID_PRIVATE_KEY:priv,VAPID_SUBJECT:subject}=process.env;
if(!pub||!priv||!subject)throw Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are required');
webpush.setVapidDetails(subject,pub,priv);
await acquireWorkerLock('push');
const db=new PrismaClient(),monitor=connectHeartbeatReporter('push');let stopping=false,timer,inFlight;
async function loop(){if(stopping)return;inFlight=(async()=>{const expanded=await expandPushEvent(db);const sent=await deliverPush(db,(subscription,payload,{ttl})=>webpush.sendNotification(subscription,payload,{TTL:ttl,timeout:8000}));return expanded||sent})();try{const busy=await inFlight;monitor.success();if(!stopping)timer=setTimeout(loop,busy?0:500)}catch(e){monitor.failure();console.error('Push worker error');if(!stopping)timer=setTimeout(loop,2000)}finally{inFlight=null}}
async function stop(){if(stopping)return;stopping=true;monitor.close();clearTimeout(timer);const deadline=setTimeout(()=>process.exit(1),15000);deadline.unref();try{if(inFlight)await inFlight.catch(()=>{});await db.$disconnect();clearTimeout(deadline);process.exit(0)}catch{process.exit(1)}}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());console.log('Push worker started');void loop();
