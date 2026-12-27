import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import sharp from 'sharp';
import pg from 'pg';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
const url=process.env.TEST_DATABASE_URL,secret='test-secret-with-at-least-thirty-two-characters';

test('admin overview and version-checked, audited avatar removal',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}});try{
  const user=role=>db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:`Test ${role}`,password_hash:'test',role}}),admin=await user('ADMIN'),fan=await user('FAN');
  const auth=u=>'Bearer '+jwt.sign({},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'}),image=await sharp({create:{width:20,height:20,channels:3,background:'red'}}).png().toBuffer();
  const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),avatarStorage:'database',aiProviderConfigured:true});
  for(const path of ['/api/admin/overview','/api/admin/avatars','/api/admin/audit']){assert.equal((await request(app).get(path)).status,401);assert.equal((await request(app).get(path).set('Authorization',auth(fan))).status,403)}
  let r=await request(app).get('/api/admin/overview').set('Authorization',auth(admin));assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');assert.equal(r.body.provider.configured,true);assert.equal(r.body.provider.status,'CONFIGURED_UNVERIFIED');assert.ok(r.body.teams.some(t=>t.fictional&&t.playerCount===18&&t.activePlayers===18));assert.ok(Array.isArray(r.body.queues));assert.ok(r.body.databaseBytes===null||r.body.databaseBytes>0);assert.equal(JSON.stringify(r.body).includes('GEMINI_API_KEY'),false);
  const team=r.body.teams.find(t=>t.fictional);r=await request(app).get(`/api/admin/teams/${team.id}/players`).set('Authorization',auth(admin));assert.equal(r.status,200);assert.equal(r.body.players.length,18);assert.ok(r.body.players.every(p=>p.id&&p.role));assert.equal((await request(app).get('/api/admin/teams/invalid/players').set('Authorization',auth(admin))).status,404);
  let upload=await request(app).put('/api/me/avatar').set('Authorization',auth(fan)).set('Content-Type','image/png').send(image);assert.equal(upload.status,200);const oldUrl=upload.body.avatarUrl,oldVersion=new URL(oldUrl,'http://example.invalid').searchParams.get('v');
  r=await request(app).get('/api/admin/avatars?limit=50').set('Authorization',auth(admin));assert.equal(r.status,200);assert.ok(r.body.avatars.some(a=>a.userId===fan.id&&a.version===oldVersion));assert.equal((await request(app).get('/api/admin/avatars?limit=0').set('Authorization',auth(admin))).status,400);
  const remove=`/api/admin/avatars/${fan.id}/remove`;assert.equal((await request(app).post(remove).set('Authorization',auth(fan)).send({expectedVersion:oldVersion,reason:'Reported content'})).status,403);
  assert.equal((await request(app).post(remove).set('Authorization',auth(admin)).send({expectedVersion:oldVersion,reason:'bad'})).status,400);
  assert.equal((await request(app).post(remove).set('Authorization',auth(admin)).send({expectedVersion:oldVersion,reason:'Bad\nreason'})).status,400);
  upload=await request(app).put('/api/me/avatar').set('Authorization',auth(fan)).set('Content-Type','image/png').send(image);const newUrl=upload.body.avatarUrl,newVersion=new URL(newUrl,'http://example.invalid').searchParams.get('v');
  assert.equal((await request(app).post(remove).set('Authorization',auth(admin)).send({expectedVersion:oldVersion,reason:'Reported content'})).status,409);assert.equal((await request(app).get(newUrl)).status,200);
  const concurrent=await Promise.all([request(app).post(remove).set('Authorization',auth(admin)).send({expectedVersion:newVersion,reason:'Reported content'}),request(app).post(remove).set('Authorization',auth(admin)).send({expectedVersion:newVersion,reason:'Reported content'})]);assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);assert.equal((await request(app).get(newUrl)).status,404);
  const events=await db.adminAuditEvent.findMany({where:{target_user_id:fan.id}});assert.equal(events.length,1);assert.equal(events[0].admin_id,admin.id);assert.equal(events[0].target_version,newVersion);assert.equal(events[0].reason,'Reported content');assert.equal((await db.user.findUniqueOrThrow({where:{id:fan.id}})).avatar_url,null);await assert.rejects(db.adminAuditEvent.update({where:{id:events[0].id},data:{reason:'Changed reason'}}));
  r=await request(app).get('/api/admin/audit').set('Authorization',auth(admin));assert.equal(r.status,200);assert.ok(r.body.events.some(e=>e.id===events[0].id));assert.equal(r.body.events.find(e=>e.id===events[0].id).reason,'Reported content');
  const actor=await user('ADMIN');upload=await request(app).put('/api/me/avatar').set('Authorization',auth(fan)).set('Content-Type','image/png').send(image);const latestVersion=new URL(upload.body.avatarUrl,'http://example.invalid').searchParams.get('v');
  const locker=new pg.Client({connectionString:url});await locker.connect();let locking=true;try{await locker.query('BEGIN');await locker.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[actor.id]);const pid=(await locker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;const pending=request(app).post(remove).set('Authorization',auth(actor)).send({expectedVersion:latestVersion,reason:'Reported content'}).then(x=>x);const deadline=Date.now()+12000;let blocked=false;while(Date.now()<deadline){const waiting=await db.$queryRaw`SELECT pid FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))`;if(waiting.length){blocked=true;break}await new Promise(resolve=>setTimeout(resolve,40))}assert.ok(blocked,'Admin transaction must wait on user lock');await locker.query("UPDATE users SET role='FAN' WHERE id=$1",[actor.id]);await locker.query('COMMIT');locking=false;assert.equal((await pending).status,403);assert.equal((await request(app).get(upload.body.avatarUrl)).status,200);assert.equal(await db.adminAuditEvent.count({where:{target_user_id:fan.id}}),1)}finally{if(locking)await locker.query('ROLLBACK').catch(()=>{});await locker.end()}
  await request(app).delete('/api/me/avatar').set('Authorization',auth(fan));
  const limited=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:false,retryAfter:30})});r=await request(limited).post(remove).set('Authorization',auth(admin)).send({expectedVersion:newVersion,reason:'Reported content'});assert.equal(r.status,429);assert.equal(r.headers['retry-after'],'30');
  const disconnected=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>{throw Error('offline')}});assert.equal((await request(disconnected).post(remove).set('Authorization',auth(admin)).send({expectedVersion:newVersion,reason:'Reported content'})).status,503);
 }finally{await db.$disconnect()}
});
