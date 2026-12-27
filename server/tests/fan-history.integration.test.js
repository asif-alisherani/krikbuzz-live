import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_DATABASE_URL,secret='test-secret-with-at-least-thirty-two-characters';
const ball=(runs=0,wicket=false)=>({batRuns:runs,extraRuns:0,extraType:null,wicketType:wicket?'CAUGHT':null});

test('private lifetime predictions, stats, filtered history and recorded highlights',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='fan-history-'+randomUUID();let now=new Date(Date.now()+5000);
 const tick=async delivery=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>delivery})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now});
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Fan History',password_hash:'test'}}),other=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Other Fan',password_hash:'test'}}),admin=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Admin',password_hash:'test',role:'ADMIN'}});
  const predict=async(user,bucket)=>{const m=await db.match.findUniqueOrThrow({where:{id}});return db.prediction.create({data:{user_id:user.id,over_id:m.prediction_over_id,bucket}})};
  const firstFanPrediction=await predict(fan,'MID');await predict(other,'LOW');for(const d of [ball(4),ball(6),ball(0,true),ball(),ball(),ball()])await tick(d);await predict(fan,'MID');for(let i=0;i<6;i++)await tick(ball(1));
  await predict(fan,'LOW');for(let i=0;i<6;i++)await tick(ball());const voided=await predict(fan,'LOW');await tick(ball(1));
  for(let i=0;i<12;i++)await tick(ball(1));await predict(fan,'LOW'); // Live match is excluded from completed history and statistics.
  const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true})});const auth=u=>'Bearer '+jwt.sign({},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'}),base=`/api/matches/${id}`;
  const list=await request(app).get('/api/matches');assert.equal(list.status,200);assert.equal(list.body.matches.find(x=>x.id===id).cycle.number,4);
  for(const endpoint of ['/api/me/stats','/api/me/predictions']){assert.equal((await request(app).get(endpoint)).status,401);assert.equal((await request(app).get(endpoint).set('Authorization',auth(admin))).status,403)}
  let r=await request(app).get('/api/me/stats').set('Authorization',auth(fan));assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');assert.deepEqual(r.body,{scope:'COMPLETED_MATCHES',scoredPredictions:3,voidPredictions:1,exactPredictions:3,exactAccuracy:100,totalPoints:30,matchesPlayed:2,bestMatchRank:1});
  await db.prediction.update({where:{id:firstFanPrediction.id},data:{points:0}});r=await request(app).get('/api/me/stats').set('Authorization',auth(fan));assert.equal(r.body.totalPoints,30);assert.equal(r.body.exactPredictions,3); // Frozen cycle leaderboard remains authoritative.
  r=await request(app).get('/api/me/stats').set('Authorization',auth(other));assert.equal(r.body.scoredPredictions,1);assert.equal(r.body.totalPoints,3);assert.equal(r.body.exactAccuracy,0);
  assert.equal((await request(app).get('/api/me/matches')).status,401);assert.equal((await request(app).get('/api/me/matches').set('Authorization',auth(admin))).status,403);
  r=await request(app).get('/api/me/matches?limit=1').set('Authorization',auth(fan));assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.body.matches.length,1);assert.ok(r.body.nextCursor);const matchCursor=r.body.nextCursor;const nextMatch=await request(app).get('/api/me/matches?limit=1&cursor='+matchCursor).set('Authorization',auth(fan));assert.equal(nextMatch.status,200);assert.equal(nextMatch.body.matches.length,1);assert.notEqual(nextMatch.body.matches[0].id,r.body.matches[0].id);assert.equal((await request(app).get('/api/me/matches?cursor='+matchCursor).set('Authorization',auth(other))).status,400);
  r=await request(app).get('/api/me/predictions?limit=2').set('Authorization',auth(fan));assert.equal(r.status,200);assert.equal(r.body.predictions.length,2);assert.ok(r.body.nextCursor);assert.ok(r.body.predictions.some(p=>p.id===voided.id&&p.status==='VOID'&&p.points===null));assert.equal(r.body.predictions.find(p=>p.id===voided.id).matchRank,1);
  const next=await request(app).get('/api/me/predictions?limit=2&cursor='+r.body.nextCursor).set('Authorization',auth(fan));assert.equal(next.body.predictions.length,2);assert.equal(next.body.nextCursor,null);assert.equal(new Set([...r.body.predictions,...next.body.predictions].map(p=>p.id)).size,4);
  assert.equal((await request(app).get('/api/me/predictions?cursor='+r.body.nextCursor).set('Authorization',auth(other))).status,400);assert.equal((await request(app).get('/api/me/predictions?limit=0').set('Authorization',auth(fan))).status,400);
  r=await request(app).get('/api/me/predictions?status=VOID&matchNumber=2').set('Authorization',auth(fan));assert.equal(r.status,200);assert.deepEqual(r.body.predictions.map(p=>p.id),[voided.id]);assert.equal((await request(app).get('/api/me/predictions?status=BAD').set('Authorization',auth(fan))).status,400);assert.equal((await request(app).get('/api/me/predictions?matchNumber=0').set('Authorization',auth(fan))).status,400);
  r=await request(app).get(base+'/history/teams');assert.equal(r.status,200);assert.equal(r.body.teams.length,2);r=await request(app).get(base+'/history?team=11111111-1111-4111-8111-111111111111');assert.equal(r.status,200);assert.equal(r.body.matches.length,3);assert.equal((await request(app).get(base+'/history?team=bad')).status,400);assert.equal((await request(app).get(base+'/history?from=2024-02-30')).status,400);assert.equal((await request(app).get(base+'/history?from=2025-01-01&to=2024-01-01')).status,400);assert.equal((await request(app).get(base+'/history?from=2000-01-01&to=2000-01-01')).body.matches.length,0);
  r=await request(app).get(base+'/history?result=TIE');assert.deepEqual(r.body.matches.map(x=>x.matchNumber),[3]);r=await request(app).get(base+'/history?result=DECIDED&limit=1');assert.equal(r.body.matches[0].matchNumber,2);assert.equal(r.body.nextCursor,'2');const following=await request(app).get(base+'/history?result=DECIDED&limit=1&cursor=2');assert.deepEqual(following.body.matches.map(x=>x.matchNumber),[1]);
  assert.equal((await request(app).get(base+'/history?result=TIE&cursor=2')).status,400);assert.equal((await request(app).get(base+'/history?result=BAD')).status,400);r=await request(app).get(base+'/history?number=1');assert.deepEqual(r.body.matches.map(x=>x.matchNumber),[1]);assert.equal((await request(app).get(base+'/history?number=0')).status,400);
  r=await request(app).get(base+'/history/1/highlights');assert.equal(r.status,200);assert.deepEqual(r.body.highlights.map(x=>x.type),['WICKET','SIX','FOUR']);assert.ok(r.body.highlights.every(x=>x.batter&&x.bowler&&x.score));assert.equal((await request(app).get(base+'/history/1/highlights?before='+r.body.highlights[1].seq)).body.highlights.length,1);assert.equal((await request(app).get(base+'/history/1/highlights?before=bad')).status,400);assert.equal((await request(app).get(base+'/history/4/highlights')).status,404);
 }finally{await db.$disconnect()}
});
