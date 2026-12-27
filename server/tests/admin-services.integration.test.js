import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import {PrismaClient} from '@prisma/client';
import {createClient} from 'redis';
import {createApp} from '../src/app.js';
import {createSimulatorManager} from '../src/simulator/manager.js';
const url=process.env.TEST_DATABASE_URL,redisUrl=process.env.TEST_REDIS_URL,secret='admin-services-integration-secret-32-characters';
test('admin login and service monitoring with isolated PostgreSQL and Redis',{skip:!url||!redisUrl},async()=>{
 process.env.SERVICE_HEARTBEAT_PREFIX=`test-admin-services:${randomUUID()}`;const db=new PrismaClient({datasources:{db:{url}}}),redis=createClient({url:redisUrl});redis.on('error',()=>{});await redis.connect();const ids=[];
 try{
  const hash=await bcrypt.hash('synthetic-password',4),admin=await db.user.create({data:{email_normalized:`${randomUUID()}@example.invalid`,display_name:'Synthetic Admin',password_hash:hash,role:'ADMIN'}});ids.push(admin.id);
  const fan=await db.user.create({data:{email_normalized:`${randomUUID()}@example.invalid`,display_name:'Synthetic Fan',password_hash:hash,role:'FAN'}});ids.push(fan.id);
  const manager=createSimulatorManager({redis,prefix:`test-services:${randomUUID()}`});const app=createApp({db,redis,jwtSecret:secret,authLimiter:async()=>({allowed:true}),simulatorManager:manager});
  const login=async(user)=>request(app).post('/api/auth/login').send({email:user.email_normalized,password:'synthetic-password'});
  const [a,f]=await Promise.all([login(admin),login(fan)]);assert.equal(a.status,200);assert.equal(f.status,200);
  assert.equal((await request(app).get('/api/admin/services')).status,401);assert.equal((await request(app).get('/api/admin/services').set('Authorization',`Bearer ${f.body.token}`)).status,403);
  const response=await request(app).get('/api/admin/services').set('Authorization',`Bearer ${a.body.token}`);assert.equal(response.status,200);assert.equal(response.body.services.find(s=>s.id==='postgres').state,'healthy');assert.equal(response.body.services.find(s=>s.id==='redis').state,'healthy');assert.equal(response.body.services.find(s=>s.id==='simulator').state,'unknown');assert.equal(response.body.services.find(s=>s.id==='push').state,'unknown');
  await db.user.update({where:{id:admin.id},data:{role:'FAN'}});assert.equal((await request(app).get('/api/admin/services').set('Authorization',`Bearer ${a.body.token}`)).status,403);
 }finally{await db.user.deleteMany({where:{id:{in:ids}}});await redis.quit();await db.$disconnect()}
});
