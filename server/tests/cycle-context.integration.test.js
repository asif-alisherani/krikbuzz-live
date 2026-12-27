import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
import {simulatorTick} from '../src/simulator/engine.js';
const url=process.env.TEST_DATABASE_URL,secret='test-secret-with-at-least-thirty-two-characters';
test('live commentary and delayed Ask stay within the current match cycle',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='context-'+randomUUID();let now=new Date(Date.now()+5000),started,release;
 const classified=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),askLimiter:async()=>({allowed:true}),classifyQuestion:async()=>{started();await gate;return 'CURRENT_SCORE'}});
 const tick=async()=>simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});
 const advance=async()=>{now=new Date(now.getTime()+2500);return tick()};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await tick();
  for(let i=0;i<11;i++)await advance();
  let snap=await request(app).get(`/api/matches/${id}`);assert.equal(snap.body.cycle.number,1);
  const oldRequest=request(app).post(`/api/matches/${id}/ask`).send({question:'Current score?',cycle:1}).then(r=>r);await classified;
  await advance(); // completes second innings and atomically starts cycle 2
  let feed=await request(app).get(`/api/matches/${id}/commentary`);assert.equal(feed.status,200);assert.deepEqual(feed.body.commentary,[]);
  snap=await request(app).get(`/api/matches/${id}`);assert.equal(snap.body.cycle.number,2);
  release();let answer=await oldRequest;assert.equal(answer.status,409);assert.equal(answer.body.error.code,'MATCH_CHANGED');
  assert.equal((await request(app).post(`/api/matches/${id}/ask`).send({question:'Current score?',cycle:1})).status,409);
  await advance();feed=await request(app).get(`/api/matches/${id}/commentary`);assert.deepEqual(feed.body.commentary.map(x=>x.seq),[13]);
  answer=await request(app).post(`/api/matches/${id}/ask`).send({question:'Current score?',cycle:2});assert.equal(answer.status,200);assert.match(answer.body.answer,/1\/0/);
  assert.equal((await request(app).get(`/api/matches/${id}/history/1/commentary`)).body.commentary.length,12);
 }finally{release?.();await db.$disconnect()}
});

test('chat is cycle-scoped and an in-flight moderated message cannot cross a match boundary',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='chat-cycle-'+randomUUID();let now=new Date(Date.now()+5000),started,release;
 const classified=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),chatLimiter:async()=>({allowed:true}),moderateChat:async text=>{if(text==='delayed'){started();await gate}return 'allow'}});
 const tick=async()=>simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});
 const advance=async()=>{now=new Date(now.getTime()+2500);return tick()};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await tick();
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Cycle Chat Fan',password_hash:'test'}});
  const {default:jwt}=await import('jsonwebtoken');const token=jwt.sign({},secret,{subject:fan.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'});
  const post=body=>request(app).post(`/api/matches/${id}/chat`).set('Authorization',`Bearer ${token}`).send(body);
  assert.equal((await post({text:'old chat',cycle:1})).status,201);for(let i=0;i<11;i++)await advance();
  const pending=post({text:'delayed',cycle:1}).then(r=>r);await classified;await advance();release();
  assert.equal((await pending).status,409);assert.equal((await post({text:'wrong cycle',cycle:1})).status,409);
  let read=await request(app).get(`/api/matches/${id}/chat`);assert.deepEqual(read.body.messages,[]);
  const sent=await post({text:'new chat',cycle:2});assert.equal(sent.status,201);assert.equal(sent.body.cycle,2);
  read=await request(app).get(`/api/matches/${id}/chat`);assert.deepEqual(read.body.messages.map(m=>m.text),['new chat']);
  assert.equal(await db.chatMessage.count({where:{match_id:id}}),2); // previous data remains stored
 }finally{release?.();await db.$disconnect()}
});

test('replay preserves sequence and cycle across rollover and suppresses stale chat wakeups',{skip:!url||!process.env.TEST_REDIS_URL},async()=>{
 const {createServer}=await import('node:http');const {WebSocket}=await import('ws');const {createClient}=await import('redis');const {attachHub}=await import('../src/realtime/hub.js');
 const db=new PrismaClient({datasources:{db:{url}}}),redis=createClient({url:process.env.TEST_REDIS_URL}),id='ws-cycle-'+randomUUID();redis.on('error',()=>{});await redis.connect();let now=new Date(Date.now()+5000),server,hub,ws;
 const tick=async()=>simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});const advance=async()=>{now=new Date(now.getTime()+2500);return tick()};
 const wait=async fn=>{const until=Date.now()+5000;while(!fn()){if(Date.now()>until)throw Error('event timeout');await new Promise(r=>setTimeout(r,20))}};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await tick();for(let i=0;i<12;i++)await advance();
  const app=createApp({db,redis,jwtSecret:secret,authLimiter:async()=>({allowed:true})});server=createServer(app);hub=await attachHub({server,db,redis,reconcileMs:50});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  ws=new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${id}&since=10`);const events=[];ws.on('message',d=>events.push(JSON.parse(d)));await wait(()=>events.some(e=>e.type==='ready'));await advance();await wait(()=>events.filter(e=>e.type==='ball').length>=3);
  assert.deepEqual(events.filter(e=>e.type==='ball').map(e=>[e.seq,e.cycle]),[[11,1],[12,1],[13,2]]);
  await redis.publish('krikbuzz:balls',JSON.stringify({type:'chat',matchId:id,message:{id:'stale',cycle:1,text:'old'}}));
  await redis.publish('krikbuzz:balls',JSON.stringify({type:'chat',matchId:id,message:{id:'current',cycle:2,text:'new'}}));await wait(()=>events.some(e=>e.type==='chat'&&e.message.id==='current'));
  await new Promise(r=>setTimeout(r,150));assert.equal(events.filter(e=>e.type==='chat'&&e.message.id==='stale').length,0);
  await redis.publish('krikbuzz:balls',JSON.stringify({type:'commentary',matchId:id,seq:12,text:'old commentary',source:'AI'}));await redis.publish('krikbuzz:balls',JSON.stringify({type:'commentary',matchId:id,seq:13,text:'new commentary',source:'AI'}));await wait(()=>events.some(e=>e.type==='commentary'&&e.seq===13));await new Promise(r=>setTimeout(r,150));assert.equal(events.filter(e=>e.type==='commentary'&&e.seq===12).length,0);assert.equal(events.find(e=>e.type==='commentary'&&e.seq===13).cycle,2);
 }finally{ws?.terminate();if(hub)await hub.close();if(server)await new Promise(r=>server.close(r));await redis.quit();await db.$disconnect()}
});
