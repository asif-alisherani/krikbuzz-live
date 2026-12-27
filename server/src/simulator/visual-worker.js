import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {processVisualEvent} from './visual-worker-core.js';
const db=new PrismaClient();let stopping=false,timer,inFlight;
async function loop(){if(stopping)return;inFlight=processVisualEvent(db);try{const count=await inFlight;if(!stopping)timer=setTimeout(loop,count?0:500)}catch(e){console.error('Visual worker failed:',e.message);if(!stopping)timer=setTimeout(loop,5000)}finally{inFlight=null}}
async function stop(){if(stopping)return;stopping=true;clearTimeout(timer);const deadline=setTimeout(()=>process.exit(1),10000);deadline.unref();try{if(inFlight)await inFlight.catch(()=>{});await db.$disconnect();clearTimeout(deadline);process.exit(0)}catch{process.exit(1)}}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());console.log('Visual worker started');void loop();
