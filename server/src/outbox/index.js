import {acquireWorkerLock} from '../supervisor/worker-lock.js';
import {connectHeartbeatReporter} from '../admin/heartbeat.js';
import 'dotenv/config';import {PrismaClient} from '@prisma/client';import {createClient} from 'redis';import {dispatchBatch} from './dispatcher.js';import {createOutboxLoop} from './loop.js';
await acquireWorkerLock('outbox');
const db=new PrismaClient(),redis=createClient({url:process.env.REDIS_URL||'redis://localhost:6379'});redis.on('error',e=>console.error('Outbox Redis:',e.message));await redis.connect();const monitor=connectHeartbeatReporter('outbox');
const loop=createOutboxLoop({dispatch:()=>dispatchBatch(db,redis),monitor,cleanup:async()=>{await db.$disconnect();if(redis.isOpen)await redis.quit()}});
async function shutdown(){const deadline=setTimeout(()=>process.exit(1),15000);deadline.unref();try{await loop.stop();clearTimeout(deadline);process.exit(0)}catch{console.error('Outbox shutdown failed');process.exit(1)}}
process.on('SIGTERM',()=>void shutdown());process.on('SIGINT',()=>void shutdown());console.log('Ball and chat outbox dispatcher started');loop.start();
