// Disposable localhost databases only. Adds synthetic users, matches and avatars; never run on real data.
import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {createRequire} from 'node:module';
const sharp=createRequire(new URL('../server/package.json',import.meta.url))('sharp');
import {createApp} from '../server/src/app.js';
import {simulatorTick} from '../server/src/simulator/engine.js';
const url=process.env.BENCH_DATABASE_URL;if(!url)throw Error('Set BENCH_DATABASE_URL to a disposable localhost krikbuzz_bench_* database.');
const parsed=new URL(url);if(!['127.0.0.1','localhost','::1','[::1]'].includes(parsed.hostname)||!/^\/krikbuzz_bench_[a-z0-9_]+$/.test(parsed.pathname)||process.env.BENCH_DISPOSABLE_CONFIRM!=='yes')throw Error('Refusing: use a disposable local krikbuzz_bench_* database and BENCH_DISPOSABLE_CONFIRM=yes.');
const db=new PrismaClient({datasources:{db:{url}}}),id='bench-'+randomUUID(),secret='local-benchmark-secret-32-characters-only';let now=new Date(Date.now()-600000);
const tick=async()=>{now=new Date(now.getTime()+2500);await simulatorTick(db,{matchId:id,now,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})})};
const summarize=(name,times,statuses)=>{times.sort((a,b)=>a-b);const p=n=>Math.round(times[Math.min(times.length-1,Math.floor(times.length*n))]*10)/10;return {name,requests:times.length,p50_ms:p(.5),p95_ms:p(.95),max_ms:p(1),statuses}};
async function run(name,count,concurrency,fn){const times=[],statuses={};let cursor=0;await Promise.all(Array.from({length:concurrency},async()=>{while(true){const i=cursor++;if(i>=count)break;const started=performance.now(),r=await fn(i);times.push(performance.now()-started);statuses[r.status]=(statuses[r.status]||0)+1;if(name.includes('avatar')&&r.status===503&&r.headers['retry-after']!=='3')throw Error('Busy avatar response must include Retry-After: 3')}}));const out=summarize(name,times,statuses);console.log(JSON.stringify(out));return out}
try{
 await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,{matchId:id,now});
 const users=Array.from({length:60},(_,i)=>({id:randomUUID(),email_normalized:`bench-${randomUUID()}@example.invalid`,display_name:`Benchmark fan ${i}`,password_hash:'not-a-login'}));await db.user.createMany({data:users});
 for(let cycle=0;cycle<15;cycle++){const m=await db.match.findUniqueOrThrow({where:{id}});await db.prediction.createMany({data:users.map((u,i)=>({user_id:u.id,over_id:m.prediction_over_id,created_at:now,bucket:i%3===0?'LOW':i%3===1?'MID':'HIGH'}))});for(let b=0;b<12;b++)await tick()}
 const app=createApp({db,redis:{},jwtSecret:secret,authLimiter:async()=>({allowed:true}),avatarStorage:'database'});const tokens=users.map(u=>'Bearer '+jwt.sign({},secret,{subject:u.id,issuer:'krikbuzz-live',audience:'krikbuzz-client',expiresIn:'1h'}));const png=await sharp({create:{width:640,height:480,channels:3,background:'#efb347'}}).png().toBuffer();
 console.log(JSON.stringify({dataset:{cycles:15,users:users.length,predictions:900,match:id},note:'local in-process HTTP; synthetic data; limiter mocked; no TLS, Redis or network latency'}));
 const results=[];
 results.push(await run('lifetime leaderboard',100,10,()=>request(app).get('/api/leaderboards/lifetime?limit=20')));
 results.push(await run('weekly leaderboard',100,10,()=>request(app).get('/api/leaderboards/weekly?limit=20')));
 results.push(await run('archive team and dates',100,10,()=>request(app).get(`/api/matches/${id}/history?team=11111111-1111-4111-8111-111111111111&from=2000-01-01&to=2099-01-01`)));
 results.push(await run('personal history filtered',100,10,i=>request(app).get('/api/me/predictions?status=SCORED&limit=20').set('Authorization',tokens[i%tokens.length])));
 results.push(await run('avatar uploads, concurrency 2',40,2,i=>request(app).put('/api/me/avatar').set('Authorization',tokens[i%tokens.length]).set('Content-Type','image/png').send(png)));
 results.push(await run('avatar uploads, concurrency 10',40,10,i=>request(app).put('/api/me/avatar').set('Authorization',tokens[i%tokens.length]).set('Content-Type','image/png').send(png)));
 if(results.some(r=>Object.keys(r.statuses).some(s=>s!=='200'&&!(r.name.includes('concurrency 10')&&s==='503'))))process.exitCode=1;
}finally{await db.$disconnect()}
