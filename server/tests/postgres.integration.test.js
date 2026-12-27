// Opt-in integration test: use a migrated, seeded disposable PostgreSQL database.
import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import request from 'supertest';import {PrismaClient} from '@prisma/client';import {createApp} from '../src/app.js';
const url=process.env.TEST_DATABASE_URL;
test('PostgreSQL-backed match snapshot and ordered replay', {skip:!url}, async()=>{
 const db=new PrismaClient({datasources:{db:{url}}});const match='integration-'+randomUUID(),cycle=randomUUID(),innings=randomUUID(),over=randomUUID();const ta='11111111-1111-4111-8111-111111111111',tb='22222222-2222-4222-8222-222222222222',batter='10000000-0000-4000-8000-000000000001',bowler='20000000-0000-4000-8000-000000000001';
 try{
  await db.$executeRaw`INSERT INTO matches (id,team_a_id,team_b_id) VALUES (${match},${ta}::uuid,${tb}::uuid)`;
  await db.$executeRaw`INSERT INTO match_cycles (id,match_id,cycle_no,overs_limit) VALUES (${cycle}::uuid,${match},1,5)`;
  await db.$executeRaw`INSERT INTO innings (id,match_id,cycle_id,innings_no,ordinal,batting_team_id,bowling_team_id,runs,legal_balls) VALUES (${innings}::uuid,${match},${cycle}::uuid,1,1,${ta}::uuid,${tb}::uuid,5,1)`;
  await db.$executeRaw`INSERT INTO overs (id,innings_id,match_id,over_no,bowler_id) VALUES (${over}::uuid,${innings}::uuid,${match},1,${bowler}::uuid)`;
  await db.$executeRaw`UPDATE matches SET current_innings_id=${innings}::uuid,last_seq=2 WHERE id=${match}`;
  await db.$executeRaw`INSERT INTO balls (match_id,innings_id,over_id,seq,legal,ball_in_over,bat_runs,extra_runs,extra_type,batter_id,bowler_id,score_after) VALUES (${match},${innings}::uuid,${over}::uuid,1,false,1,0,1,'WIDE',${batter}::uuid,${bowler}::uuid,'{"runs":1,"wickets":0,"legalBalls":0}'::jsonb),(${match},${innings}::uuid,${over}::uuid,2,true,1,4,0,NULL,${batter}::uuid,${bowler}::uuid,'{"runs":5,"wickets":0,"legalBalls":1}'::jsonb)`;
  const app=createApp({db,redis:{isReady:true,ping:async()=> 'PONG'},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});
  let r=await request(app).get(`/api/matches/${match}`);assert.equal(r.status,200);assert.equal(r.body.seq,2);assert.equal(r.body.score.overs,'0.1');assert.equal(r.body.score.runRate,30);
  r=await request(app).get(`/api/matches/${match}/balls?since=0`);assert.equal(r.status,200);assert.deepEqual(r.body.balls.map(b=>b.seq),[1,2]);assert.deepEqual(r.body.balls.map(b=>b.legal),[false,true]);
  r=await request(app).get(`/api/matches/${match}/balls?since=1`);assert.deepEqual(r.body.balls.map(b=>b.seq),[2]);
  r=await request(app).get('/api/matches/nonexistent/balls?since=0');assert.equal(r.status,404);
 }finally{await db.$disconnect()}
});
