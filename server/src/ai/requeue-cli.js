import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {requeueFailedCommentary} from './requeue-failed.js';
const matchId=process.env.AI_REQUEUE_MATCH_ID;
const limit=Number(process.env.AI_REQUEUE_LIMIT||100);
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply'))throw Error('Only --apply is supported');
const db=new PrismaClient();
try{const result=await requeueFailedCommentary(db,{matchId,limit,apply});console.log(JSON.stringify({...result,note:apply?'Jobs requeued. Run again to recover another batch.':'Dry run only; add --apply to requeue.'}));}
finally{await db.$disconnect()}
