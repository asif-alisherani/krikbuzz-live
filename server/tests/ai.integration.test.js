import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {createServer} from 'node:http';import request from 'supertest';import {PrismaClient} from '@prisma/client';import {createClient} from 'redis';import {WebSocket} from 'ws';import {simulatorTick} from '../src/simulator/engine.js';import {createApp} from '../src/app.js';import {answerFromFacts} from '../src/ai/ask.js';import {createAskLimiter} from '../src/ai/ask-limiter.js';import {processCommentaryBatch} from '../src/ai/commentary-worker.js';import {commentaryOptions,createCommentaryGenerator} from '../src/ai/commentary.js';import {dispatchBatch} from '../src/outbox/dispatcher.js';import {attachHub} from '../src/realtime/hub.js';
const url=process.env.TEST_DATABASE_URL,redisUrl=process.env.TEST_REDIS_URL;const wait=fn=>new Promise((resolve,reject)=>{let t=Date.now();function check(){if(fn())resolve();else if(Date.now()-t>5000)reject(Error('timeout'));else setTimeout(check,15)}check()});
test('Ask facts are DB-grounded and worker persists validated AI commentary + websocket event',{skip:!url||!redisUrl},async()=>{const db=new PrismaClient({datasources:{db:{url}}}),redis=createClient({url:redisUrl});redis.on('error',()=>{});await redis.connect();const id='ai-test-'+randomUUID(),server=createServer(),hub=await attachHub({server,db,redis,reconcileMs:150});await new Promise(r=>server.listen(0,'127.0.0.1',r));let ws;try{await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:4,extraRuns:0,extraType:null,wicketType:null})});assert.match(await answerFromFacts(db,id,'CURRENT_SCORE'),/4\/0 after 0\.1/);assert.match(await answerFromFacts(db,id,'TOP_SCORER'),/4 runs from 1 ball/);assert.match(await answerFromFacts(db,id,'CURRENT_SCORE',undefined,'hi'),/0\.1 ओवर के बाद 4\/0/);assert.match(await answerFromFacts(db,id,'TOP_SCORER',undefined,'hi'),/1 गेंद पर 4 रन/);assert.match(await answerFromFacts(db,id,'RUN_RATE',undefined,'hi'),/24\.00 रन प्रति ओवर/);assert.match(await answerFromFacts(db,id,'WICKETS',undefined,'hi'),/0 विकेट/);assert.match(await answerFromFacts(db,id,'UNKNOWN',undefined,'hi'),/केवल सहेजे/);assert.match(await answerFromFacts(db,id,'RUN_RATE'),/24\.00/);assert.match(await answerFromFacts(db,id,'UNKNOWN'),/only answer/);
 const app=createApp({db,redis,jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true}),askLimiter:ip=>createAskLimiter(redis)(ip+id),classifyQuestion:async q=>q==='Who leads?'?'TOP_SCORER':'UNKNOWN'});let r=await request(app).post(`/api/matches/${id}/ask`).send({question:'Who leads?'});assert.equal(r.status,200);assert.match(r.body.answer,/4 runs/);r=await request(app).post(`/api/matches/${id}/ask?lang=hi`).send({question:'Who leads?'});assert.match(r.body.answer,/1 गेंद पर 4 रन/);assert.equal((await request(app).post(`/api/matches/${id}/ask?lang=fr`).send({question:'Who leads?'})).status,400);r=await request(app).post(`/api/matches/${id}/ask`).send({question:'Other season?'});assert.match(r.body.answer,/only answer/);
 const messages=[];ws=new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=${id}&since=1`);ws.on('message',d=>messages.push(JSON.parse(d)));await wait(()=>messages.some(m=>m.type==='ready'));const generate=createCommentaryGenerator(async input=>{const values=JSON.parse(input.text);return {lead:values.leads[1],outcome:values.outcomes[0],closing:'NONE'}});assert.equal(await processCommentaryBatch(db,generate,{matchId:id}),1);for(let i=0;i<30;i++){await dispatchBatch(db,redis,{limit:100});if(await db.outboxEvent.count({where:{match_id:id,event_type:'COMMENTARY_READY',dispatched_at:null}})===0)break}await wait(()=>messages.some(m=>m.type==='commentary'));const commentary=await db.commentary.findFirst({where:{rel_ball_id:{match_id:id}}});assert.equal(commentary.source,'AI');assert.match(commentary.text,/^Here is the delivery:/);assert.equal(commentary.ai_job_status,'SUCCEEDED');assert.equal(messages.find(m=>m.type==='commentary').seq,1);
 }finally{ws?.terminate();await hub.close();await new Promise(r=>server.close(r));await redis.quit();await db.$disconnect()}});
test('AI commentary failure keeps fallback and eventually marks job failed',{skip:!url},async()=>{const db=new PrismaClient({datasources:{db:{url}}}),id='ai-fail-'+randomUUID();try{await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});await processCommentaryBatch(db,async()=>{throw Error('simulated')},{matchId:id,maxAttempts:1});const c=await db.commentary.findFirst({where:{rel_ball_id:{match_id:id}}});assert.equal(c.source,'FALLBACK');assert.equal(c.ai_job_status,'FAILED');const job=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'COMMENTARY_REQUESTED'}});assert.ok(job.dispatched_at);assert.equal(job.last_error_code,'AI_GENERATION_FAILED')}finally{await db.$disconnect()}});

test('default commentary retries survive repeated outages and eventually persist AI output',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='ai-retry-'+randomUUID();
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});now=new Date(now.getTime()+2500);
  await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:4,extraRuns:0,extraType:null,wicketType:null})});
  for(let i=1;i<=7;i++){
   assert.equal(await processCommentaryBatch(db,async()=>{throw Error('provider unavailable')},{matchId:id}),1);
   const job=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'COMMENTARY_REQUESTED'}});
   const commentary=await db.commentary.findFirst({where:{rel_ball_id:{match_id:id}}});
   assert.equal(job.attempts,i);assert.equal(job.dispatched_at,null);assert.equal(job.last_error_code,'AI_GENERATION_FAILED');assert.ok(job.available_at>Date.now());
   assert.equal(commentary.ai_job_status,'PENDING');assert.equal(commentary.source,'FALLBACK');
   // Skip real backoff time in this disposable integration fixture.
   await db.outboxEvent.update({where:{id:job.id},data:{available_at:new Date(0)}});
  }
  assert.equal(await processCommentaryBatch(db,async ball=>commentaryOptions(ball)[0],{matchId:id}),1);
  const job=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'COMMENTARY_REQUESTED'}});
  const commentary=await db.commentary.findFirst({where:{rel_ball_id:{match_id:id}}});
  assert.ok(job.dispatched_at);assert.equal(job.attempts,8);assert.equal(job.last_error_code,null);
  assert.equal(commentary.source,'AI');assert.equal(commentary.ai_job_status,'SUCCEEDED');
  assert.equal(await db.outboxEvent.count({where:{match_id:id,event_type:'COMMENTARY_READY'}}),1);
 }finally{await db.$disconnect()}
});

test('failed AI recovery is dry-run by default, bounded, concurrent safe, and leaves success alone',{skip:!url},async()=>{
 const {requeueFailedCommentary}=await import('../src/ai/requeue-failed.js');
 const db=new PrismaClient({datasources:{db:{url}}}),id='ai-requeue-'+randomUUID();
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});
  for(let i=0;i<3;i++){now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});}
  await processCommentaryBatch(db,async()=>{throw Error('outage')},{matchId:id,maxAttempts:1});
  await processCommentaryBatch(db,async()=>{throw Error('outage')},{matchId:id,maxAttempts:1});
  await processCommentaryBatch(db,async ball=>commentaryOptions(ball)[0],{matchId:id});
  assert.equal((await requeueFailedCommentary(db,{matchId:id,limit:1})).matched,1);
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},ai_job_status:'FAILED'}}),2);
  const results=await Promise.all([requeueFailedCommentary(db,{matchId:id,limit:1,apply:true}),requeueFailedCommentary(db,{matchId:id,limit:1,apply:true})]);
  assert.equal(results.reduce((sum,x)=>sum+x.matched,0),2);
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},ai_job_status:'PENDING'}}),2);
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},ai_job_status:'SUCCEEDED',source:'AI'}}),1);
  assert.equal((await requeueFailedCommentary(db,{matchId:id,apply:true})).matched,0);
  for(let i=0;i<2;i++)await processCommentaryBatch(db,async ball=>commentaryOptions(ball)[0],{matchId:id});
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},ai_job_status:'SUCCEEDED',source:'AI'}}),3);
  await assert.rejects(requeueFailedCommentary(db,{matchId:id,limit:0}));
 }finally{await db.$disconnect()}
});

test('slow commentary generation cannot block later committed deliveries',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='ai-slow-'+randomUUID();let release;const gate=new Promise(resolve=>{release=resolve});
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});
  const tick=async()=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})})};await tick();let entered=false;
  const worker=processCommentaryBatch(db,async ball=>{entered=true;await gate;return commentaryOptions(ball)[0]},{matchId:id});await wait(()=>entered);
  for(let i=0;i<4;i++)assert.equal((await tick()).status,'committed');
  assert.equal((await db.match.findUnique({where:{id}})).last_seq,5n);assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},source:'FALLBACK'}}),5);
  release();assert.equal(await worker,1);assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},source:'AI'}}),1);
 }finally{release?.();await db.$disconnect()}
});

test('Redis provider budget is shared across independent clients and reserves interactive slots',{skip:!redisUrl},async()=>{
 const {createProviderBudget,readProviderBudgetConfig,ProviderBudgetError}=await import('../src/ai/provider-budget.js');
 const namespace='test-'+randomUUID();
 const config=readProviderBudgetConfig({AI_PROVIDER_RPM:'3',AI_PROVIDER_RPD:'3',AI_INTERACTIVE_RESERVED_RPM:'1',AI_INTERACTIVE_RESERVED_RPD:'1',AI_PROVIDER_BUDGET_NAMESPACE:namespace});
 const r1=createClient({url:redisUrl}),r2=createClient({url:redisUrl});
 r1.on('error',()=>{});r2.on('error',()=>{});await Promise.all([r1.connect(),r2.connect()]);
 try{
  const a=createProviderBudget(r1,config),b=createProviderBudget(r2,config);
  await Promise.all([a.acquire('background'),b.acquire('background')]);
  await assert.rejects(a.acquire('background'),ProviderBudgetError);
  await b.acquire('interactive');await assert.rejects(a.acquire('interactive'),ProviderBudgetError);
  await a.coolDown(2000);await assert.rejects(b.acquire('interactive'),e=>e instanceof ProviderBudgetError&&e.retryAfterMs>=1000);
 }finally{await r1.del(['krikbuzz:ai-budget:{'+namespace+'}:requests','krikbuzz:ai-budget:{'+namespace+'}:cooldown']);await Promise.allSettled([r1.quit(),r2.quit()]);}
});

test('batched commentary waits for a group, claims each ball, then flushes an aged partial group',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='ai-batch-'+randomUUID();
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  let now=new Date(Date.now()+5000);
  await simulatorTick(db,{matchId:id,now});
  const ball=async()=>{now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:4,extraRuns:0,extraType:null,wicketType:null})})};
  let calls=0;
  const opts={matchId:id,concurrency:2,batchWaitMs:18000,generateBatch:async balls=>{calls++;return balls.map(b=>commentaryOptions(b)[0])}};
  const single=()=>{throw Error('Expected batched generation')};
  await ball();
  assert.equal(await processCommentaryBatch(db,single,opts),0);
  assert.equal(calls,0);
  await ball();
  assert.equal(await processCommentaryBatch(db,single,opts),2);
  assert.equal(calls,1);
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},source:'AI'}}),2);
  await ball();
  await db.outboxEvent.updateMany({where:{match_id:id,event_type:'COMMENTARY_REQUESTED',dispatched_at:null},data:{available_at:new Date(0)}});
  assert.equal(await processCommentaryBatch(db,single,opts),1);
  assert.equal(calls,2);
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},source:'AI'}}),3);
  assert.equal(await db.outboxEvent.count({where:{match_id:id,event_type:'COMMENTARY_READY'}}),3);
 }finally{await db.$disconnect()}
});
