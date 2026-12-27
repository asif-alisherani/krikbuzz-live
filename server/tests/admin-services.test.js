import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';
const secret='admin-services-test-secret-at-least-32-chars';
function setup({redisDown=false,dbDown=false,heartbeat='running',role='ADMIN',active=true,queues=false,hub=false}={}){
 const db={user:{findUnique:async()=>({id:'u1',role,is_active:active})},$queryRaw:async()=>{if(dbDown)throw Error('private database detail');return [{ok:1}]},match:{findUnique:async()=>({status:'LIVE',last_seq:5n,rel_current_innings_id:{rel_cycle_id:{cycle_no:3}}})},ball:{findMany:async()=>[{created_at:new Date('2026-01-01T00:00:01Z')},{created_at:new Date('2026-01-01T00:00:00Z')}]}};
 if(queues)db.outboxEvent={findMany:async()=>Array.from({length:101},(_,i)=>({created_at:new Date('2026-01-01T00:00:00Z'),last_error_code:i===0?'SECRET_SHOULD_NOT_LEAK':null}))};
 const redis={isReady:!redisDown,ping:async()=>{if(redisDown)throw Error();return 'PONG'},get:async()=>null};
 const simulatorManager={status:async()=>{if(heartbeat==='failure')throw Error('private redis error');return heartbeat==='running'?{running:true,lastHeartbeat:new Date().toISOString()}:{running:false}}};
 const app=createApp({db,redis,jwtSecret:secret,authLimiter:async()=>({allowed:true}),simulatorManager,hubHealth:hub?()=>({attached:true,subscriberReady:true}):undefined});
 const token=jwt.sign({role:'ADMIN'},secret,{subject:'u1',issuer:'krikbuzz-live',audience:'krikbuzz-client'});return {app,token};
}
test('service status requires active database admin role and is non-cached',async()=>{
 let {app,token}=setup();assert.equal((await request(app).get('/api/admin/services')).status,401);
 let response=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`);assert.equal(response.status,200);assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.body.readOnly,true);assert.equal(response.body.match.number,3);assert.equal(response.body.match.lastSeq,5);assert.equal(response.body.match.lastIntervalMs,1000);assert.equal(response.body.services.find(s=>s.id==='simulator').state,'observed');assert.equal(response.body.services.find(s=>s.id==='ai-worker').state,'unknown');assert.equal(response.body.services.find(s=>s.id==='postgres').state,'healthy');
 ({app,token}=setup({role:'FAN'}));assert.equal((await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`)).status,403);
 ({app,token}=setup({active:false}));assert.equal((await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`)).status,401);
});
test('service status reports unavailable dependencies and unknown heartbeat without exposing details',async()=>{
 const {app,token}=setup({redisDown:true,dbDown:true,heartbeat:'failure'});const r=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`);assert.equal(r.status,200);for(const id of ['redis','postgres'])assert.equal(r.body.services.find(s=>s.id===id).state,'unavailable');assert.equal(r.body.services.find(s=>s.id==='simulator').state,'unknown');assert.doesNotMatch(JSON.stringify(r.body),/private/);
});
test('missing heartbeat remains unknown and no new control endpoint exists',async()=>{
 const {app,token}=setup({heartbeat:'missing'});const r=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`);assert.equal(r.body.services.find(s=>s.id==='simulator').state,'unknown');assert.equal((await request(app).post('/api/admin/services/simulator/stop').set('Authorization',`Bearer ${token}`)).status,404);
});

test('bounded queue and websocket observation do not leak error values',async()=>{
 const {app,token}=setup({queues:true,hub:true});const r=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token}`);assert.equal(r.status,200);const queue=r.body.services.find(s=>s.id==='outbox').queue;assert.equal(queue.pendingSample,100);assert.equal(queue.atLeast,true);assert.equal(queue.errorsInSample,1);assert.doesNotMatch(JSON.stringify(r.body),/SECRET_SHOULD_NOT_LEAK/);assert.equal(r.body.services.find(s=>s.id==='websocket').state,'observed');
});
test('pause observation requires fresh worker heartbeat and matching development policy version',async()=>{
 const secret2='another-test-secret-at-least-32-characters',user='abc',current={version:3,desired_enabled:false};let reportVersion=2;const db={user:{findUnique:async()=>({id:user,role:'ADMIN',is_active:true})},$queryRaw:async()=>[{ok:1}],servicePolicy:{findUnique:async()=>current},match:{findUnique:async()=>null},ball:{findMany:async()=>[]}};const redis={isReady:true,ping:async()=>'PONG',get:async key=>key.endsWith(':simulator')?JSON.stringify({service:'simulator',updatedAt:new Date().toISOString(),result:'ok',simulator:{state:'paused',policyVersion:reportVersion,mode:'development'}}):null};const app=createApp({db,redis,jwtSecret:secret2,authLimiter:async()=>({allowed:true}),servicePolicyMode:'development'}),token2=jwt.sign({},secret2,{subject:user,issuer:'krikbuzz-live',audience:'krikbuzz-client'});let r=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token2}`);assert.equal(r.body.services.find(s=>s.id==='simulator').control.observed,'unknown');reportVersion=3;r=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${token2}`);assert.equal(r.body.services.find(s=>s.id==='simulator').control.observed,'paused');
});
