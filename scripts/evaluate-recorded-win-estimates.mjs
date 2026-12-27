// Read-only, bounded retrospective diagnostic; not user-visible historical estimates or real-world calibration.
import {PrismaClient,Prisma} from '@prisma/client';
import {evaluateRecordedCycle,summarizeEvaluation} from '../server/src/matches/probability-evaluation.js';
const url=process.env.DIAGNOSTIC_DATABASE_URL;if(!url)throw Error('Set DIAGNOSTIC_DATABASE_URL to a database accessible with a read-only role.');
const limit=Number(process.env.DIAGNOSTIC_CYCLES||100);if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('DIAGNOSTIC_CYCLES must be 1–500.');
const db=new PrismaClient({datasources:{db:{url}}});
try{
 const data=await db.$transaction(async tx=>{
  await tx.$executeRaw`SET TRANSACTION READ ONLY`;
  const cycles=await tx.matchCycle.findMany({where:{status:'COMPLETED',overs_limit:5},orderBy:[{ended_at:'desc'},{id:'desc'}],take:limit,select:{id:true,status:true,overs_limit:true,result_type:true,winner_team_id:true}});
  const ids=cycles.map(c=>c.id);if(!ids.length)return {cycles,innings:[],balls:[],fixtures:[],lineups:[]};
  const [innings,balls,fixtures,lineups]=await Promise.all([
   tx.innings.findMany({where:{cycle_id:{in:ids}},select:{id:true,cycle_id:true,innings_no:true,status:true,batting_team_id:true,bowling_team_id:true,runs:true,wickets:true,legal_balls:true,target:true}}),
   tx.$queryRaw`WITH ranked AS (SELECT i.cycle_id,b.innings_id,b.seq,b.bat_runs,b.extra_runs,b.legal,b.wicket_type,b.score_after,ROW_NUMBER() OVER (PARTITION BY i.cycle_id ORDER BY b.seq) AS rn FROM innings i JOIN balls b ON b.innings_id=i.id WHERE i.cycle_id IN (${Prisma.join(ids.map(id=>Prisma.sql`${id}::uuid`))})) SELECT cycle_id,innings_id,seq,bat_runs,extra_runs,legal,wicket_type,score_after FROM ranked WHERE rn<=1001`,
   tx.matchFixtureDetail.findMany({where:{cycle_id:{in:ids}},select:{cycle_id:true,pitch:true}}),
   tx.matchLineup.findMany({where:{cycle_id:{in:ids}},select:{cycle_id:true,team_id:true,bowling_order:true,batting_skill_snapshot:true,bowling_skill_snapshot:true,aggression_snapshot:true,consistency_snapshot:true}})
  ]);return {cycles,innings,balls,fixtures,lineups};
 },{isolationLevel:'RepeatableRead',timeout:30000});
 const results=data.cycles.map(c=>evaluateRecordedCycle(c,data.innings.filter(i=>i.cycle_id===c.id),data.balls.filter(b=>b.cycle_id===c.id),data.fixtures.find(f=>f.cycle_id===c.id)||null,data.lineups.filter(l=>l.cycle_id===c.id)));
 console.log(JSON.stringify({method:'retrospective 512-rollout replay at first 15 legal balls in each innings',selection:`Most recent up to ${limit} completed five-over cycles in this database`,disclaimer:'Simulated recorded matches only; no real-world calibration. Estimates reconstructed later, not captured historical user-visible predictions. Model and match generator can be related; selection bias, small samples and dependent match sequences limit interpretation. No identifiers or individual results are emitted.',...summarizeEvaluation(results)},null,2));
}finally{await db.$disconnect()}
