import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {PrismaClient} from '@prisma/client';
import {createClient} from 'redis';
import {WebSocket} from 'ws';
import request from 'supertest';
import {attachHub} from '../src/realtime/hub.js';
import {createApp} from '../src/app.js';
import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_DATABASE_URL,redisUrl=process.env.TEST_REDIS_URL;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitUntil(fn,ms=12000){const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await sleep(20)}throw Error('Timed out waiting for WebSocket events')}
const ball=r=>({batRuns:r,extraRuns:0,extraType:null,wicketType:null});

test('final result, predictions and frozen leaderboard commit together; incomplete finalization rolls back',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='finalize-'+randomUUID();let now=new Date(Date.now()+5000);
 const advance=async(r=1)=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>ball(r)})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now});
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Snapshot Name',password_hash:'test'}}),other=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Other',password_hash:'test'}});
  let match=await db.match.findUniqueOrThrow({where:{id}});const first=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}}),over=await db.over.findUniqueOrThrow({where:{id:match.prediction_over_id}});
  const prediction=await db.prediction.create({data:{user_id:fan.id,over_id:over.id,bucket:'MID'}});
  for(let i=0;i<11;i++)await advance();
  // Simulate corrupt historical state; last delivery must roll back rather than finalize partially.
  const dangling=await db.prediction.create({data:{user_id:other.id,over_id:over.id,bucket:'LOW'}});
  await assert.rejects(advance(),/pending predictions/);match=await db.match.findUniqueOrThrow({where:{id}});assert.equal(match.last_seq,11n);assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:first.cycle_id}})).status,'LIVE');
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM cycle_finalizations WHERE cycle_id=${first.cycle_id}::uuid`)[0].n,0);
  await db.prediction.update({where:{id:dangling.id},data:{status:'VOID',settled_at:now}});const result=await advance();assert.equal(result.seq,12);
  const cycle=await db.matchCycle.findUniqueOrThrow({where:{id:first.cycle_id}});assert.equal(cycle.status,'COMPLETED');assert.equal(cycle.result_type,'TIE');assert.equal(cycle.result_text,'Match tied');assert.equal(cycle.winner_team_id,null);
  const marker=await db.$queryRaw`SELECT final_ball_seq FROM cycle_finalizations WHERE cycle_id=${cycle.id}::uuid`;assert.equal(marker.length,1);assert.equal(marker[0].final_ball_seq,12n);
  const app=createApp({db,redis:{},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});const path=`/api/matches/${id}/history/1/leaderboard`;
  let rank=await request(app).get(path);assert.equal(rank.body.leaderboard[0].points,10);assert.equal(rank.body.leaderboard[0].user.name,'Snapshot Name');
  await db.user.update({where:{id:fan.id},data:{display_name:'Changed Name'}});await db.prediction.update({where:{id:prediction.id},data:{points:0}});
  rank=await request(app).get(path);assert.equal(rank.body.leaderboard[0].points,10);assert.equal(rank.body.leaderboard[0].user.name,'Snapshot Name');
  await assert.rejects(db.$executeRaw`UPDATE cycle_leaderboard_snapshots SET total_points=0 WHERE cycle_id=${cycle.id}::uuid`);
  const events=await db.$queryRaw`SELECT ball_seq,event_type FROM match_lifecycle_events WHERE match_id=${id} ORDER BY ball_seq,event_order`;
  assert.deepEqual(events.map(e=>[Number(e.ball_seq),e.event_type]),[[1,'MATCH_STARTED'],[1,'INNINGS_STARTED'],[6,'INNINGS_COMPLETED'],[6,'INNINGS_STARTED'],[12,'INNINGS_COMPLETED'],[12,'MATCH_COMPLETED'],[12,'MATCH_STARTED'],[12,'INNINGS_STARTED']]);
 }finally{await db.$disconnect()}
});

test('50 websocket clients receive ordered transition lifecycle and reconnect replay',{skip:!url||!redisUrl,timeout:60000},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),redis=createClient({url:redisUrl});redis.on('error',()=>{});await redis.connect();const server=createServer(),hub=await attachHub({server,db,redis,reconcileMs:100,heartbeatMs:30000});await new Promise(r=>server.listen(0,'127.0.0.1',r));const id='transition-ws-'+randomUUID(),clients=[];let now=new Date(Date.now()+5000);
 const connect=since=>{const ws=new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${id}&since=${since}`),messages=[];ws.on('message',d=>messages.push(JSON.parse(d)));ws.on('error',()=>{});clients.push(ws);return {ws,messages}};
 const tick=async()=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,fictionalFixtures:true,makeBall:()=>ball(1)})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now,fictionalFixtures:true});for(let i=0;i<11;i++)await tick();
  const subscribers=Array.from({length:50},()=>connect(5));await waitUntil(()=>subscribers.every(c=>c.messages.some(m=>m.type==='ready')),20000);
  for(const c of subscribers){assert.deepEqual(c.messages.filter(m=>m.type==='ball').map(m=>m.seq),[6,7,8,9,10,11]);assert.deepEqual(c.messages.find(m=>m.seq===6).lifecycle.map(e=>e.type),['INNINGS_COMPLETED','INNINGS_STARTED'])}
  await tick();await waitUntil(()=>subscribers.every(c=>c.messages.some(m=>m.type==='ball'&&m.seq===12)),20000);
  for(const c of subscribers){const last=c.messages.find(m=>m.type==='ball'&&m.seq===12);assert.deepEqual(last.lifecycle.map(e=>e.type),['INNINGS_COMPLETED','MATCH_COMPLETED','MATCH_STARTED','INNINGS_STARTED']);assert.equal(last.lifecycle[1].result,'TIE');assert.equal(last.lifecycle[2].cycle,2);assert.equal(last.rotationMode,'ROTATED');assert.equal(last.lifecycle[2].rotationMode,'ROTATED');assert.equal(new Set(last.lifecycle.map(e=>e.eventId)).size,4)}
  const replay=connect(11),caughtUp=connect(12);await waitUntil(()=>replay.messages.some(m=>m.type==='ready')&&caughtUp.messages.some(m=>m.type==='ready'));
  assert.deepEqual(replay.messages.filter(m=>m.type==='ball').map(m=>m.seq),[12]);assert.equal(replay.messages.find(m=>m.seq===12).lifecycle[1].resultText,'Match tied');assert.equal(caughtUp.messages.filter(m=>m.type==='ball').length,0);
  await tick();await waitUntil(()=>replay.messages.some(m=>m.type==='ball'&&m.seq===13)&&caughtUp.messages.some(m=>m.type==='ball'&&m.seq===13));assert.deepEqual(replay.messages.filter(m=>m.type==='ball').map(m=>m.seq),[12,13]);assert.deepEqual(caughtUp.messages.filter(m=>m.type==='ball').map(m=>m.seq),[13]);
 }finally{for(const ws of clients)ws.terminate();await hub.close();await new Promise(r=>server.close(r));await redis.quit();await db.$disconnect()}
});

test('completed wins and early-chase void predictions are finalized correctly',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}});
 try{for(const scenario of ['first-wins','chase-wins']){
  const id=`result-${scenario}-`+randomUUID();let now=new Date(Date.now()+5000);const advance=async(r)=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>ball(r)})};
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now});
  for(let i=0;i<6;i++)await advance(1);let match=await db.match.findUniqueOrThrow({where:{id}}),inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});const cycleId=inning.cycle_id;
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Fan',password_hash:'test'}});const prediction=await db.prediction.create({data:{user_id:fan.id,over_id:match.prediction_over_id,bucket:'LOW'}});
  if(scenario==='first-wins'){for(let i=0;i<6;i++)await advance(0)}else{await advance(6);await advance(1)}
  const cycle=await db.matchCycle.findUniqueOrThrow({where:{id:cycleId}}),p=await db.prediction.findUniqueOrThrow({where:{id:prediction.id}});
  if(scenario==='first-wins'){assert.equal(cycle.result_type,'TEAM_A_WIN');assert.match(cycle.result_text,/won by 6 runs$/);assert.equal(p.status,'SCORED');assert.equal(p.points,10);const stat=await db.playerInningsStat.findUniqueOrThrow({where:{innings_id_player_id:{innings_id:inning.id,player_id:inning.bowler_id}}});assert.equal(stat.legal_balls_bowled,6);assert.equal(stat.maidens,1)}else{assert.equal(cycle.result_type,'TEAM_B_WIN');assert.match(cycle.result_text,/won by 10 wickets$/);assert.equal(p.status,'VOID');assert.equal(p.points,null)}
  const rows=await db.$queryRaw`SELECT count(*)::int AS n FROM cycle_leaderboard_snapshots WHERE cycle_id=${cycleId}::uuid`;assert.equal(rows[0].n,scenario==='first-wins'?1:0);
 }}finally{await db.$disconnect()}
});

test('fixture creation failure after settlement rolls back the entire match boundary and permits retry',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='boundary-rollback-'+randomUUID();let now=new Date(Date.now()+5000);
 const tick=async(random=Math.random)=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,fictionalFixtures:true,random,makeBall:()=>ball(1)})};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now,fictionalFixtures:true});
  for(let i=0;i<6;i++)await tick();let match=await db.match.findUniqueOrThrow({where:{id}}),innings=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});const cycleId=innings.cycle_id,overId=match.prediction_over_id;
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Boundary Fan',password_hash:'test'}}),prediction=await db.prediction.create({data:{user_id:fan.id,over_id:overId,bucket:'MID'}});
  for(let i=0;i<5;i++)await tick();const before=await db.match.findUniqueOrThrow({where:{id}}),beforeInnings=await db.innings.findUniqueOrThrow({where:{id:before.current_innings_id}});assert.equal(before.last_seq,11n);assert.equal(beforeInnings.runs,5);
  // This RNG is only used while planning the next fictional fixture, after the
  // final delivery, prediction settlement and finalization writes have occurred.
  await assert.rejects(tick(()=>1),/Invalid fixture random source/);
  const after=await db.match.findUniqueOrThrow({where:{id}});assert.equal(after.last_seq,11n);assert.equal(after.current_innings_id,before.current_innings_id);assert.equal((await db.innings.findUniqueOrThrow({where:{id:before.current_innings_id}})).runs,5);
  assert.equal((await db.prediction.findUniqueOrThrow({where:{id:prediction.id}})).status,'PENDING');assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:cycleId}})).status,'LIVE');
  assert.equal(await db.ball.count({where:{match_id:id}}),11);assert.equal(await db.matchCycle.count({where:{match_id:id}}),1);
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM cycle_finalizations WHERE cycle_id=${cycleId}::uuid`)[0].n,0);
  assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM match_lifecycle_events WHERE match_id=${id} AND ball_seq=12`)[0].n,0);
  assert.equal(await db.outboxEvent.count({where:{match_id:id,ball_seq:12n}}),0);
  assert.equal((await tick()).seq,12);const settled=await db.prediction.findUniqueOrThrow({where:{id:prediction.id}});assert.equal(settled.status,'SCORED');assert.equal(settled.points,10);
  assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:cycleId}})).status,'COMPLETED');assert.equal(await db.matchCycle.count({where:{match_id:id}}),2);
  const final=await db.$queryRaw`SELECT f.final_ball_seq,s.total_points FROM cycle_finalizations f JOIN cycle_leaderboard_snapshots s ON s.cycle_id=f.cycle_id WHERE f.cycle_id=${cycleId}::uuid`;assert.equal(final.length,1);assert.equal(final[0].final_ball_seq,12n);assert.equal(final[0].total_points,10n);
 }finally{await db.$disconnect()}
});
