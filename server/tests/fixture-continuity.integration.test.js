import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {PrismaClient} from '@prisma/client';
import request from 'supertest';
import {simulatorTick} from '../src/simulator/engine.js';
import {createApp} from '../src/app.js';
const url=process.env.TEST_CONTINUITY_DATABASE_URL;
const seed=(s=17)=>()=>((s=(s*48271)%2147483647)/2147483647);
const unordered=ids=>[...ids].sort().join(':');

test('pool loss triggers labelled snapshot reuse and normal rotation resumes on recovery',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='continuity-'+randomUUID();let now=new Date(Date.now()+5000);
 const options={matchId:id,now,fictionalFixtures:true,random:seed(),makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})};
 const tick=async()=>{now=new Date(now.getTime()+2500);options.now=now;return simulatorTick(db,options)};
 try{
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,options);
  let match=await db.match.findUniqueOrThrow({where:{id}}),first=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});const firstCycle=await db.matchCycle.findUniqueOrThrow({where:{id:first.cycle_id}});assert.equal(firstCycle.rotation_mode,'ROTATED');
  const firstTeams=await db.matchCycleTeam.findMany({where:{cycle_id:first.cycle_id}}),firstPlayers=await db.matchLineup.findMany({where:{cycle_id:first.cycle_id},orderBy:[{team_id:'asc'},{batting_order:'asc'}]});
  for(let i=0;i<11;i++)await tick();await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:false}});
  assert.equal((await tick()).seq,12);match=await db.match.findUniqueOrThrow({where:{id}});let current=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});
  const fallback=await db.matchCycle.findUniqueOrThrow({where:{id:current.cycle_id}});assert.equal(fallback.rotation_mode,'FALLBACK_REUSE');
  const fallbackTeams=await db.matchCycleTeam.findMany({where:{cycle_id:fallback.id}}),fallbackPlayers=await db.matchLineup.findMany({where:{cycle_id:fallback.id},orderBy:[{team_id:'asc'},{batting_order:'asc'}]});
  assert.equal(unordered(firstTeams.map(t=>t.team_id)),unordered(fallbackTeams.map(t=>t.team_id)));assert.deepEqual(fallbackPlayers.map(p=>p.player_id),firstPlayers.map(p=>p.player_id));
  const app=createApp({db,redis:{},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});let response=await request(app).get(`/api/matches/${id}`);assert.equal(response.body.cycle.rotationMode,'FALLBACK_REUSE');response=await request(app).get(`/api/matches/${id}/scorecard`);assert.equal(response.body.cycle.rotationMode,'FALLBACK_REUSE');
  for(let i=0;i<6;i++)await tick();assert.equal((await db.match.findUniqueOrThrow({where:{id}})).last_seq,18n);
  await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:true}});for(let i=0;i<6;i++)await tick();
  match=await db.match.findUniqueOrThrow({where:{id}});current=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});const recovered=await db.matchCycle.findUniqueOrThrow({where:{id:current.cycle_id}});assert.equal(recovered.rotation_mode,'ROTATED');assert.equal(match.last_seq,24n);
  const recoveredTeams=await db.matchCycleTeam.findMany({where:{cycle_id:recovered.id}});assert.notEqual(unordered(recoveredTeams.map(t=>t.team_id)),unordered(fallbackTeams.map(t=>t.team_id)));
 }finally{await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:true}});await db.$disconnect()}
});

test('first opt-in with unavailable fictional pool keeps legacy play active and labelled',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='legacy-fallback-'+randomUUID(),now=new Date(Date.now()+5000);
 try{await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:false}});await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});
  assert.equal((await simulatorTick(db,{matchId:id,now,fictionalFixtures:true,random:seed()})).status,'initialized');const match=await db.match.findUniqueOrThrow({where:{id}}),inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:inning.cycle_id}})).rotation_mode,'FALLBACK_LEGACY');assert.equal(inning.batting_team_id,'11111111-1111-4111-8111-111111111111');
  const ball=await simulatorTick(db,{matchId:id,now:new Date(now.getTime()+2500),fictionalFixtures:true,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})});assert.equal(ball.seq,1);
 }finally{await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:true}});await db.$disconnect()}
});

test('simulator worker starts with a depleted pool and commits fallback deliveries',{skip:!url||!process.env.TEST_REDIS_URL},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='worker-fallback-'+randomUUID();let child,output='';
 try{
  await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:false}});await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});
  child=spawn(process.execPath,['server/src/simulator/index.js'],{cwd:process.cwd().endsWith('/server')?'..':'.',env:{...process.env,DATABASE_URL:url,REDIS_URL:process.env.TEST_REDIS_URL,SIM_MATCH_ID:id,DEMO_TICK_MS:'200',FICTIONAL_FIXTURES_ENABLED:'true'}});child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  const deadline=Date.now()+30000;let match;while(Date.now()<deadline){if(child.exitCode!==null)throw Error(`Worker exited ${child.exitCode}: ${output}`);match=await db.match.findUniqueOrThrow({where:{id}});if(match.last_seq>=2n)break;await new Promise(r=>setTimeout(r,75))}
  assert.ok(match.last_seq>=2n,`No committed balls: ${output}`);const innings=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal((await db.matchCycle.findUniqueOrThrow({where:{id:innings.cycle_id}})).rotation_mode,'FALLBACK_LEGACY');assert.match(output,/continuity fallback/);
 }finally{if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>{const timer=setTimeout(()=>{child.kill('SIGKILL');resolve()},4000);child.once('exit',()=>{clearTimeout(timer);resolve()})})}await db.team.updateMany({where:{is_fictional_pool:true},data:{is_active:true}});await db.$disconnect()}
});
