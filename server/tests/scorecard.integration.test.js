import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import request from 'supertest';import {PrismaClient} from '@prisma/client';import {createApp} from '../src/app.js';import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_DATABASE_URL;
test('scorecard returns actual batting, bowling, extras and fall of wickets from PostgreSQL',{skip:!url},async()=>{const db=new PrismaClient({datasources:{db:{url}}}),id='scorecard-test-'+randomUUID();let now=new Date(Date.now()+5000);try{await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:2}});const tick=async ball=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>ball})};await tick();await tick({batRuns:0,extraRuns:1,extraType:'WIDE',wicketType:null});await tick({batRuns:4,extraRuns:0,extraType:null,wicketType:null});await tick({batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'});const app=createApp({db,redis:{},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});const r=await request(app).get(`/api/matches/${id}/scorecard`);assert.equal(r.status,200);const i=r.body.innings[0];assert.equal(r.body.seq,3);assert.deepEqual([i.runs,i.wickets,i.overs],[5,1,'0.2']);assert.equal(i.extras.total,1);assert.equal(i.extras.wides,1);assert.equal(i.batting.find(x=>x.runs===4).balls,2);assert.equal(i.bowling[0].runs,5);assert.equal(i.bowling[0].wickets,1);assert.equal(i.fallOfWickets[0].runs,5);assert.equal(i.fallOfWickets[0].wickets,1);assert.equal(i.yetToBat.length,8);assert.equal((await request(app).get('/api/matches/does-not-exist/scorecard')).status,404)}finally{await db.$disconnect()}});

test('scorecard counts no-balls faced but not wides while over and bowler count legal balls',{skip:!url},async()=>{
 const {answerFromFacts}=await import('../src/ai/ask.js');
 const db=new PrismaClient({datasources:{db:{url}}}),id='scorecard-extras-'+randomUUID();let now=new Date(Date.now()+5000);
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:2}});
  const tick=async ball=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>ball})};
  await tick();await tick({batRuns:0,extraRuns:1,extraType:'WIDE',wicketType:null});
  await tick({batRuns:4,extraRuns:1,extraType:'NO_BALL',wicketType:null});
  await tick({batRuns:0,extraRuns:0,extraType:null,wicketType:null});
  const app=createApp({db,redis:{},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});
  const response=await request(app).get(`/api/matches/${id}/scorecard`);assert.equal(response.status,200);
  const innings=response.body.innings[0],batter=innings.batting.find(x=>x.runs===4),bowler=innings.bowling[0];
  assert.deepEqual([innings.runs,innings.overs,innings.extras.wides,innings.extras.noBalls],[6,'0.1',1,1]);
  assert.deepEqual([batter.runs,batter.balls,batter.fours,batter.strikeRate],[4,2,1,200]);
  assert.deepEqual([bowler.overs,bowler.runs],['0.1',6]);
  assert.match(await answerFromFacts(db,id,'TOP_SCORER'),/4 runs from 2 balls/);
 }finally{await db.$disconnect()}
});
