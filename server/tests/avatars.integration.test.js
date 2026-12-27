import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {PrismaClient} from '@prisma/client';
import {createApp} from '../src/app.js';
const url=process.env.TEST_DATABASE_URL,secret='test-secret-with-at-least-thirty-two-characters';

test('avatar uploads are authenticated, sanitized, replaceable and removable',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}});try{
  const password='avatar-test-password',hash=await bcrypt.hash(password,4),fan=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Avatar Fan',password_hash:hash}}),other=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Other',password_hash:hash}}),admin=await db.user.create({data:{email_normalized:randomUUID()+'@example.invalid',display_name:'Admin',password_hash:hash,role:'ADMIN'}});
  const token=u=>'Bearer '+jwt.sign({},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'}),auth=token(fan);
  const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),avatarStorage:'database'}),source=await sharp({create:{width:320,height:210,channels:3,background:{r:220,g:80,b:40}}}).jpeg().withMetadata({orientation:6}).toBuffer();
  // With no override, uploads use database storage; owners can immediately remove the image.
  if(!process.env.AVATAR_STORAGE){const defaults=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true})});assert.equal((await request(defaults).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/jpeg').send(source)).status,200);assert.equal((await request(defaults).delete('/api/me/avatar').set('Authorization',auth)).status,200)}
  assert.equal((await request(app).put('/api/me/avatar').set('Content-Type','image/jpeg').send(source)).status,401);
  assert.equal((await request(app).put('/api/me/avatar').set('Authorization',token(admin)).set('Content-Type','image/jpeg').send(source)).status,403);
  assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/svg+xml').send('<svg/>')).status,415);
  assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(source)).status,415);
  assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/jpeg').send(Buffer.from([255,216,255,1,2,3]))).status,400);
  const oversizedImage=await readFile(new URL('./fixtures/avatar-large.png',import.meta.url)),animatedImage=await readFile(new URL('./fixtures/avatar-animated.webp',import.meta.url));assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(oversizedImage)).status,400);assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/webp').send(animatedImage)).status,400);
  const tooBig=Buffer.alloc(3*1024*1024+1);tooBig[0]=255;tooBig[1]=216;tooBig[2]=255;assert.equal((await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/jpeg').send(tooBig)).status,413);
  let r=await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/jpeg').send(source);assert.equal(r.status,200);assert.equal(r.headers['cache-control'],'no-store');const first=r.body.avatarUrl;assert.match(first,new RegExp(`^/api/avatars/${fan.id}\\?v=`));
  r=await request(app).get(first);assert.equal(r.status,200);assert.match(r.headers['content-type'],/^image\/webp/);assert.equal(r.headers['cache-control'],'no-store');const metadata=await sharp(r.body).metadata();assert.equal(metadata.width,192);assert.equal(metadata.height,192);assert.equal(metadata.format,'webp');assert.equal(metadata.exif,undefined);assert.equal(metadata.icc,undefined);
  r=await request(app).post('/api/auth/login').send({email:fan.email_normalized,password});assert.equal(r.status,200);assert.equal(r.body.user.avatarUrl,first);
  const png=await sharp({create:{width:100,height:110,channels:3,background:'green'}}).png().toBuffer();r=await request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(png);assert.equal(r.status,200);const second=r.body.avatarUrl;assert.notEqual(second,first);assert.equal((await request(app).get(first)).status,404);assert.equal((await request(app).get(second)).status,200);
  const disabledWithImage=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),avatarStorage:'disabled'});assert.equal((await request(disabledWithImage).get(second)).status,200);assert.equal((await request(disabledWithImage).delete('/api/me/avatar').set('Authorization',auth)).status,200);assert.equal((await request(disabledWithImage).get(second)).status,404);
  const concurrent=await Promise.all([request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/jpeg').send(source),request(app).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(png)]);assert.ok(concurrent.every(x=>x.status===200));const current=(await db.user.findUniqueOrThrow({where:{id:fan.id}})).avatar_url;assert.ok(concurrent.some(x=>x.body.avatarUrl===current));assert.equal((await request(app).get(current)).status,200);assert.equal((await request(app).get(concurrent.find(x=>x.body.avatarUrl!==current).body.avatarUrl)).status,404);
  assert.equal((await request(app).delete('/api/me/avatar').set('Authorization',token(other))).status,200);assert.equal((await request(app).get(current)).status,200);
  await db.user.update({where:{id:fan.id},data:{is_active:false}});assert.equal((await request(app).get(current)).status,404);await db.user.update({where:{id:fan.id},data:{is_active:true}});
  assert.equal((await request(app).delete('/api/me/avatar').set('Authorization',auth)).status,200);assert.equal((await request(app).get(current)).status,404);assert.equal((await db.user.findUniqueOrThrow({where:{id:fan.id}})).avatar_url,null);assert.equal(await db.fanAvatar.count({where:{user_id:fan.id}}),0);
  assert.equal((await request(app).get('/api/avatars/not-a-uuid')).status,404);
  // A role change between authentication and persistence must prevent the upload.
  const locker=new pg.Client({connectionString:url});await locker.connect();let locking=true;try{await locker.query('BEGIN');await locker.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[other.id]);const pid=(await locker.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;const pending=request(app).put('/api/me/avatar').set('Authorization',token(other)).set('Content-Type','image/png').send(png).then(x=>x);const deadline=Date.now()+12000;let blocked=false;while(Date.now()<deadline){const waiting=await db.$queryRaw`SELECT pid FROM pg_stat_activity WHERE ${pid}::int=ANY(pg_blocking_pids(pid))`;if(waiting.length){blocked=true;break}await new Promise(resolve=>setTimeout(resolve,40))}assert.ok(blocked,'Avatar transaction must wait on user lock');await locker.query("UPDATE users SET role='ADMIN' WHERE id=$1",[other.id]);await locker.query('COMMIT');locking=false;assert.equal((await pending).status,401);assert.equal(await db.fanAvatar.count({where:{user_id:other.id}}),0)}finally{if(locking)await locker.query('ROLLBACK').catch(()=>{});await locker.end()}
  const disabled=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),avatarStorage:'disabled'});assert.equal((await request(disabled).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(png)).status,503);assert.equal((await request(disabled).delete('/api/me/avatar').set('Authorization',auth)).status,200);
  const limited=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:false,retryAfter:90}),avatarStorage:'database'});r=await request(limited).put('/api/me/avatar').set('Authorization',auth).set('Content-Type','image/png').send(png);assert.equal(r.status,429);assert.equal(r.headers['retry-after'],'90');
  const offlineLimiter=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>{throw Error('offline')},avatarStorage:'database'});assert.equal((await request(offlineLimiter).delete('/api/me/avatar').set('Authorization',auth)).status,503);
 }finally{await db.$disconnect()}
});
