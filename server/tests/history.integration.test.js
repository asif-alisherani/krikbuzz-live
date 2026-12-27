import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_DATABASE_URL,secret='test-secret-with-at-least-thirty-two-characters';
test('completed cycle archive is paginated, isolated, read-only and preserves fan predictions',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='history-'+randomUUID();let now=new Date(Date.now()+5000);
 const tick=async()=>simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});
 const advance=async()=>{now=new Date(now.getTime()+2500);return tick()};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await tick();
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Archive Fan',password_hash:'test'}});
  const other=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Other Fan',password_hash:'test'}});
  const auth=u=>'Bearer '+jwt.sign({},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'});
  const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true})}),base=`/api/matches/${id}`;
  assert.equal((await request(app).post(base+'/predictions').set('Authorization',auth(fan)).send({innings:1,over:1,bucket:'6-10'})).status,201);
  for(let i=0;i<12;i++)await advance();
  let score=await request(app).get(base+'/history/1/scorecard');assert.equal(score.status,200);assert.equal(score.body.cycle.number,1);assert.deepEqual(score.body.innings.map(i=>i.runs),[6,6]);
  let ranks=await request(app).get(base+'/history/1/leaderboard');assert.equal(ranks.body.leaderboard[0].points,10);
  let live=await request(app).get(base+'/leaderboard');assert.equal(live.body.cycle,2);assert.equal(live.body.leaderboard.length,0);
  assert.equal((await request(app).get(base+'/history/1/my-predictions')).status,401);
  let mine=await request(app).get(base+'/history/1/my-predictions').set('Authorization',auth(fan));assert.equal(mine.body.predictions[0].actualRuns,6);assert.equal(mine.body.predictions[0].points,10);
  assert.deepEqual((await request(app).get(base+'/history/1/my-predictions').set('Authorization',auth(other))).body.predictions,[]);
  assert.equal((await request(app).get(base+'/history/2/scorecard')).status,404);
  assert.equal((await request(app).get(base+'/history/1/commentary')).body.commentary.length,12);
  for(let i=0;i<12;i++)await advance();
  const after=await request(app).get(base+'/history/1/scorecard');assert.deepEqual(after.body.innings,score.body.innings);
  const first=await request(app).get(base+'/history?limit=1');assert.equal(first.body.matches[0].matchNumber,2);assert.equal(first.body.nextCursor,'2');
  const second=await request(app).get(base+'/history?limit=1&cursor=2');assert.equal(second.body.matches[0].matchNumber,1);assert.equal(second.body.nextCursor,null);
  assert.equal((await request(app).get(base+'/history?cursor=999999')).status,400);
  assert.equal((await request(app).get(base+'/history?limit=51')).status,400);
  assert.equal((await request(app).get(base+'/history/1/leaderboard')).body.leaderboard[0].points,10);
 }finally{await db.$disconnect()}
});
