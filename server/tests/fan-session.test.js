import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {createApp} from '../src/app.js';
test('tab restoration revalidates active fans, rejects expired and admin tokens, and returns no secrets',async()=>{
 const secret='unit-test-only-use-at-least-32-characters';
 const user={id:'fan-1',role:'FAN',email_normalized:'fan@example.invalid',display_name:'Fan',is_active:true,password_hash:'never-send-this'};
 const app=createApp({db:{user:{findUnique:async()=>user}},jwtSecret:secret,authLimiter:async()=>({allowed:true})});
 const token=expiresIn=>jwt.sign({role:user.role},secret,{algorithm:'HS256',subject:user.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn});
 const read=t=>request(app).get('/api/auth/session').set('Authorization','Bearer '+t);
 const result=await read(token(300));
 assert.equal(result.status,200);assert.match(result.headers['cache-control'],/no-store/);
 assert.equal(result.body.user.name,'Fan');assert.equal(result.body.user.role,'FAN');assert.equal(result.body.token,undefined);
 assert.doesNotMatch(result.text,/never-send-this/);
 assert.equal((await read(token(-1))).status,401);
 user.is_active=false;assert.equal((await read(token(300))).status,401);
 user.is_active=true;user.role='ADMIN';assert.equal((await read(token(300))).status,403);
});
