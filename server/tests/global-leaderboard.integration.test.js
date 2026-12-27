import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import express from 'express';
import {registerGlobalLeaderboards} from '../src/fans/leaderboards.js';
import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_RANKING_DATABASE_URL;
const secret='test-secret-with-at-least-thirty-two-characters';
const delivery=n=>({batRuns:n,extraRuns:0,extraType:null,wicketType:null});
const monday=d=>new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()-(d.getUTCDay()+6)%7));

test('weekly and lifetime standings use scored completed cycles, UTC weeks and stable page cutoff',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='rank-test-'+randomUUID();let now=new Date(Date.now()+10000);
 const tick=async n=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>delivery(n)})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now});
  const makeUser=role=>db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:`Rank ${role}`,password_hash:'test',role}}),fan=await makeUser('FAN'),other=await makeUser('FAN'),zero=await makeUser('FAN'),admin=await makeUser('ADMIN');
  const predict=async(u,bucket)=>{const m=await db.match.findUniqueOrThrow({where:{id}});return db.prediction.create({data:{user_id:u.id,over_id:m.prediction_over_id,bucket}})};
  await predict(fan,'MID');await predict(other,'LOW');await predict(admin,'MID');for(let i=0;i<12;i++)await tick(1);
  await predict(fan,'LOW');await predict(other,'HIGH');await predict(zero,'HIGH');for(let i=0;i<6;i++)await tick(0);await tick(1);
  const cycles=await db.matchCycle.findMany({where:{match_id:id},orderBy:{cycle_no:'asc'}}),week=monday(new Date()),past=new Date(week.getTime()-86400000),current=new Date(Math.max(week.getTime(),Date.now()-2000));
  await db.matchCycle.update({where:{id:cycles[0].id},data:{started_at:past,ended_at:past}});await db.matchCycle.update({where:{id:cycles[1].id},data:{started_at:current,ended_at:current}});
  const app=express();registerGlobalLeaderboards(app,{db,fail:(res,status,code,message)=>res.status(status).json({code,message})});
  let first=await request(app).get('/api/leaderboards/weekly?limit=1');assert.equal(first.status,200);assert.equal(first.body.periodStart,week.toISOString());assert.ok(first.body.nextCursor);
  const snapshotTime=first.body.asOf,firstCursor=first.body.nextCursor;
  // A later completed cycle is excluded from the in-progress paginated view.
  await predict(other,'MID');for(let i=0;i<12;i++)await tick(1);const after=new Date();await db.matchCycle.update({where:{id:cycles[2].id},data:{started_at:after,ended_at:after}});
  const collect=async(period,start=null)=>{let data=start|| (await request(app).get(`/api/leaderboards/${period}?limit=50`)).body,entries=[...data.leaderboard],cursor=data.nextCursor,asOf=data.asOf;for(let n=0;cursor&&n<100;n++){const response=await request(app).get(`/api/leaderboards/${period}?limit=50&cursor=${encodeURIComponent(cursor)}`);assert.equal(response.status,200);data=response.body;assert.equal(data.asOf,asOf);entries.push(...data.leaderboard);cursor=data.nextCursor}assert.equal(cursor,null,'All leaderboard pages must be reachable');return {entries,asOf}};
  const old=await collect('weekly',first.body);assert.equal(old.asOf,snapshotTime);const page=old.entries;assert.equal(new Set(page.map(x=>x.user.id)).size,page.length);assert.equal(page.find(x=>x.user.id===fan.id).points,10);assert.equal(page.find(x=>x.user.id===other.id).points,0);assert.equal(page.find(x=>x.user.id===zero.id).points,0);assert.ok(!page.some(x=>x.user.id===admin.id));
  const tied=page.filter(x=>x.points===0);assert.deepEqual(tied.map(x=>x.user.id),tied.map(x=>x.user.id).sort());
  const weekly=await collect('weekly');assert.equal(weekly.entries.find(x=>x.user.id===other.id).points,10);assert.equal(weekly.entries.find(x=>x.user.id===fan.id).points,10);
  const lifetime=await collect('lifetime');assert.equal(lifetime.entries.find(x=>x.user.id===fan.id).points,20);assert.equal(lifetime.entries.find(x=>x.user.id===other.id).points,13);assert.equal(lifetime.entries.find(x=>x.user.id===zero.id).points,0);assert.ok(!lifetime.entries.some(x=>x.user.id===admin.id));
  assert.equal((await request(app).get('/api/leaderboards/weekly?limit=0')).status,400);assert.equal((await request(app).get('/api/leaderboards/weekly?cursor=bad!')).status,400);assert.equal((await request(app).get('/api/leaderboards/lifetime?cursor='+encodeURIComponent(firstCursor))).status,400);assert.equal((await request(app).get('/api/leaderboards/yearly')).status,404);
  // A cycle predating finalization snapshots must derive totals from scored predictions.
  const legacyId='legacy-'+randomUUID(),legacyAt=new Date(Date.now()-5000);await db.match.create({data:{id:legacyId,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:legacyId,now:legacyAt});const legacyMatch=await db.match.findUniqueOrThrow({where:{id:legacyId}}),legacyCycle=await db.matchCycle.findFirstOrThrow({where:{match_id:legacyId}});const legacyPrediction=await db.prediction.create({data:{user_id:other.id,over_id:legacyMatch.prediction_over_id,bucket:'MID',status:'SCORED',points:10,created_at:legacyAt,settled_at:legacyAt}});await db.matchCycle.update({where:{id:legacyCycle.id},data:{status:'COMPLETED',result_type:'TIE',ended_at:legacyAt}});const withLegacy=await collect('lifetime');assert.equal(withLegacy.entries.find(x=>x.user.id===other.id).points,23);
  const beforeLegacyChange=await request(app).get('/api/leaderboards/lifetime?limit=1');await db.prediction.update({where:{id:legacyPrediction.id},data:{points:3}});assert.equal((await request(app).get('/api/leaderboards/lifetime?cursor='+encodeURIComponent(beforeLegacyChange.body.nextCursor))).status,409);assert.equal((await collect('lifetime')).entries.find(x=>x.user.id===other.id).points,16);
  const beforeChange=await request(app).get('/api/leaderboards/lifetime?limit=1');assert.ok(beforeChange.body.nextCursor);await db.user.update({where:{id:fan.id},data:{is_active:false}});assert.equal((await request(app).get('/api/leaderboards/lifetime?cursor='+encodeURIComponent(beforeChange.body.nextCursor))).status,409);const active=await collect('lifetime');assert.ok(!active.entries.some(x=>x.user.id===fan.id));
 }finally{await db.$disconnect()}
});
