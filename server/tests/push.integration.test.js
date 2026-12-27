import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID,randomBytes} from 'node:crypto';import jwt from 'jsonwebtoken';import request from 'supertest';import {PrismaClient} from '@prisma/client';import {createApp} from '../src/app.js';import {simulatorTick} from '../src/simulator/engine.js';import {validPushEndpoint,validPushSubscription} from '../src/push/validation.js';import {expandPushEvent,deliverPush} from '../src/push/worker-core.js';
const dbUrl=process.env.TEST_DATABASE_URL,secret='push-test-secret-at-least-32-characters';
const endpoint=()=>`https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const subscription=()=>({endpoint:endpoint(),expirationTime:null,keys:{p256dh:Buffer.concat([Buffer.from([4]),randomBytes(64)]).toString('base64url'),auth:randomBytes(16).toString('base64url')}});
test('push validation rejects local/unknown hosts, credentials, invalid key sizes and protocols',()=>{const sub=subscription();assert.equal(validPushSubscription(sub),true);for(const e of ['http://fcm.googleapis.com/a','https://fcm.googleapis.com.evil.test/a','https://127.0.0.1/a','https://user@fcm.googleapis.com/a','https://fcm.googleapis.com:444/a','https://evil.test/a','https://fcm.googleapis.com/'])assert.equal(validPushEndpoint(e),false,e);assert.equal(validPushSubscription({...sub,keys:{...sub.keys,auth:'a'}}),false);assert.equal(validPushSubscription({...sub,extra:true}),false)});
test('push fan consent, secure ownership, transactional wicket fanout and retry',{skip:!dbUrl},async()=>{
 const db=new PrismaClient({datasources:{db:{url:dbUrl}}}),id='push-test-'+randomUUID();
 try{
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Push Fan',password_hash:'x',role:'FAN'}});
  const other=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Other Fan',password_hash:'x',role:'FAN'}});
  const admin=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Admin',password_hash:'x',role:'ADMIN'}});
  const token=u=>jwt.sign({role:u.role},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'});
  const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),pushPublicKey:'test-public-key'}),sub=subscription();
  assert.equal((await request(app).get('/api/push/config')).body.enabled,true);
  assert.equal((await request(app).post('/api/push/subscriptions').send(sub)).status,401);
  assert.equal((await request(app).post('/api/push/subscriptions').set('Authorization',`Bearer ${token(admin)}`).send(sub)).status,403);
  assert.equal((await request(app).post('/api/push/subscriptions').set('Authorization',`Bearer ${token(fan)}`).send({...sub,endpoint:'https://127.0.0.1/private'})).status,400);
  assert.equal((await request(app).post('/api/push/subscriptions').set('Authorization',`Bearer ${token(fan)}`).send(sub)).status,201);
  assert.equal((await request(app).post('/api/push/subscriptions').set('Authorization',`Bearer ${token(other)}`).send(sub)).status,409);
  assert.equal((await request(app).delete('/api/push/subscriptions').set('Authorization',`Bearer ${token(other)}`).send({endpoint:sub.endpoint})).status,200);assert.equal(await db.pushSubscription.count({where:{user_id:fan.id,endpoint:sub.endpoint}}),1);
  await db.user.update({where:{id:fan.id},data:{is_active:false}});assert.equal((await request(app).get('/api/push/status').set('Authorization',`Bearer ${token(fan)}`)).status,401);await db.user.update({where:{id:fan.id},data:{is_active:true}});
  assert.equal((await request(app).get('/api/push/status').set('Authorization',`Bearer ${token(fan)}`)).body.wicketsEnabled,true);
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});now=new Date(now.getTime()+2500);
  await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'})});
  assert.equal(await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'}),1);assert.equal(await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'}),0);
  const event=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED'}});assert.ok(event.dispatched_at);
  const own=await db.pushSubscription.findUnique({where:{endpoint:sub.endpoint}});await db.$executeRaw`DELETE FROM push_deliveries WHERE event_id=${event.id}::uuid AND subscription_id<>${own.id}::uuid`;
  let deliveries=await db.$queryRaw`SELECT * FROM push_deliveries WHERE event_id=${event.id}::uuid`;assert.equal(deliveries.length,1);
  assert.equal(await deliverPush(db,async()=>{let e=Error('provider');e.statusCode=503;throw e},{matchId:id}),1);
  deliveries=await db.$queryRaw`SELECT * FROM push_deliveries WHERE event_id=${event.id}::uuid`;assert.equal(deliveries[0].attempts,1);assert.equal(deliveries[0].last_error_code,'PUSH_SEND_FAILED');
  await db.$executeRaw`UPDATE push_deliveries SET available_at=now() WHERE event_id=${event.id}::uuid`;
  let sent=0;assert.equal(await deliverPush(db,async(s,payload)=>{sent++;assert.equal(s.endpoint,sub.endpoint);assert.match(JSON.parse(payload).body,/wicket/i)},{matchId:id}),1);assert.equal(sent,1);
  deliveries=await db.$queryRaw`SELECT * FROM push_deliveries WHERE event_id=${event.id}::uuid`;assert.ok(deliveries[0].delivered_at);
  assert.equal((await request(app).put('/api/push/preferences').set('Authorization',`Bearer ${token(fan)}`).send({wicketsEnabled:false})).status,200);
  now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:0,extraRuns:0,extraType:null,wicketType:'BOWLED'})});await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'});const next=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:2}});const none=await db.$queryRaw`SELECT id FROM push_deliveries WHERE event_id=${next.id}::uuid AND subscription_id=${own.id}::uuid`;assert.equal(none.length,0);
  assert.equal((await request(app).delete('/api/push/subscriptions').set('Authorization',`Bearer ${token(fan)}`).send({endpoint:sub.endpoint})).status,200);
  assert.equal(await db.pushSubscription.count({where:{endpoint:sub.endpoint}}),0);
 }finally{await db.$disconnect()}
});

test('pending deliveries respect revoked consent and remove expired provider subscriptions',{skip:!dbUrl},async()=>{
 const db=new PrismaClient({datasources:{db:{url:dbUrl}}}),id='push-revoke-'+randomUUID(),sub=subscription();
 try{
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Push Revoke',password_hash:'x',role:'FAN'}});
  const saved=await db.pushSubscription.create({data:{user_id:fan.id,endpoint:sub.endpoint,p256dh:sub.keys.p256dh,auth_secret:sub.keys.auth}});
  await db.userPreference.create({data:{user_id:fan.id,wicket_notifications:true}});
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});
  const wicket=async()=>{now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'})});await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'})};
  await wicket();const event=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:1}});await db.$executeRaw`DELETE FROM push_deliveries WHERE event_id=${event.id}::uuid AND subscription_id<>${saved.id}::uuid`;await db.userPreference.update({where:{user_id:fan.id},data:{wicket_notifications:false}});
  let sends=0;await deliverPush(db,async()=>{sends++},{matchId:id});assert.equal(sends,0);
  const first=await db.$queryRaw`SELECT d.last_error_code FROM push_deliveries d JOIN outbox_events o ON o.id=d.event_id WHERE o.match_id=${id}`;assert.equal(first[0].last_error_code,'CANCELLED_OR_STALE');
  await db.userPreference.update({where:{user_id:fan.id},data:{wicket_notifications:true}});await wicket();const event2=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:2}});await db.$executeRaw`DELETE FROM push_deliveries WHERE event_id=${event2.id}::uuid AND subscription_id<>${saved.id}::uuid`;
  await deliverPush(db,async()=>{let e=Error('gone');e.statusCode=410;throw e},{matchId:id});
  assert.equal(await db.pushSubscription.findUnique({where:{id:saved.id}}),null);
 }finally{await db.$disconnect()}
});

test('notification retries are bounded and stale wickets are not sent',{skip:!dbUrl},async()=>{
 const db=new PrismaClient({datasources:{db:{url:dbUrl}}}),id='push-stale-'+randomUUID(),sub=subscription();
 try{
  const fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Push Exhaustion',password_hash:'x',role:'FAN'}});
  const saved=await db.pushSubscription.create({data:{user_id:fan.id,endpoint:sub.endpoint,p256dh:sub.keys.p256dh,auth_secret:sub.keys.auth}});await db.userPreference.create({data:{user_id:fan.id,wicket_notifications:true}});
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});let now=new Date(Date.now()+5000);await simulatorTick(db,{matchId:id,now});
  const tick=async()=>{now=new Date(now.getTime()+2500);return simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'})})};
  await tick();await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'});
  // Other test subscriptions may also be eligible, so select our delivery explicitly.
  const first=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:1}});
  await db.$executeRaw`DELETE FROM push_deliveries WHERE event_id=${first.id}::uuid AND subscription_id<>${saved.id}::uuid`;
  await deliverPush(db,async()=>{throw Error('offline')},{matchId:id,maxAttempts:1});
  const failed=await db.$queryRaw`SELECT failed_at,last_error_code FROM push_deliveries WHERE event_id=${first.id}::uuid AND subscription_id=${saved.id}::uuid`;
  assert.ok(failed[0].failed_at);assert.equal(failed[0].last_error_code,'PUSH_SEND_FAILED');assert.equal(await deliverPush(db,async()=>{throw Error('unexpected')},{matchId:id}),0);
  await tick();const second=await db.outboxEvent.findFirst({where:{match_id:id,event_type:'PUSH_WICKET_REQUESTED',ball_seq:2}});
  await db.outboxEvent.update({where:{id:second.id},data:{created_at:new Date(Date.now()-600000)}});
  assert.equal(await expandPushEvent(db,{matchId:id,eventType:'PUSH_WICKET_REQUESTED'}),1);
  const stale=await db.$queryRaw`SELECT id FROM push_deliveries WHERE event_id=${second.id}::uuid`;assert.equal(stale.length,0);
 }finally{await db.pushSubscription.deleteMany({where:{endpoint:sub.endpoint}});await db.$disconnect()}
});
