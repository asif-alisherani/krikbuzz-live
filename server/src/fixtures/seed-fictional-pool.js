import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {seedFictionalPool} from './fictional-pool.js';
const db=new PrismaClient();
try{const result=await seedFictionalPool(db);console.log(`Fictional pool ready: ${result.teams} teams, ${result.players} players. Existing records were not overwritten.`)}catch(e){console.error('Fictional pool seed failed:',e.message);process.exitCode=1}finally{await db.$disconnect()}
