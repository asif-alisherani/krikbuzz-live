import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
import request from 'supertest';
import {simulatorTick} from '../src/simulator/engine.js';
import {seedFictionalPool} from '../src/fixtures/fictional-pool.js';
import {getScorecard} from '../src/matches/scorecard.js';
import {createApp} from '../src/app.js';
const url=process.env.TEST_DATABASE_URL,simulationUrl=process.env.TEST_SIMULATION_DATABASE_URL;
const seeded=(seed=27)=>()=>((seed=(seed*48271)%2147483647)/2147483647);
const pair=ids=>[...ids].sort().join(':');

test('opt-in fictional matches preserve lineups, bowling order, history and sequence across rollover',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='fictional-live-'+randomUUID(),random=seeded();let now=new Date(Date.now()+3000),teamOriginal,playerOriginal,teamId,playerId;
 const opts={matchId:id,now,intervalMs:2500,fictionalFixtures:true,random,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})};
 const tick=async()=>{now=new Date(now.getTime()+2500);opts.now=now;return simulatorTick(db,opts)};
 try{
  await seedFictionalPool(db);
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});
  assert.equal((await simulatorTick(db,opts)).status,'initialized');
  let match=await db.match.findUniqueOrThrow({where:{id}}),current=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}}),cycle1=current.cycle_id;
  let teams1=await db.matchCycleTeam.findMany({where:{cycle_id:cycle1}});assert.equal(teams1.length,2);assert.ok(teams1.some(t=>t.team_id===match.team_a_id&&t.bats_first));
  assert.equal(await db.matchLineup.count({where:{cycle_id:cycle1}}),22);
  const firstBatters=await db.matchLineup.findMany({where:{cycle_id:cycle1,team_id:match.team_a_id},orderBy:{batting_order:'asc'}});
  opts.makeBall=()=>({batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'});await tick();
  current=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal(current.striker_id,firstBatters[2].player_id);
  opts.makeBall=()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null});
  // Removing the flag mid-cycle must not switch this stream back to a legacy 11-player assumption.
  opts.fictionalFixtures=false;
  for(let i=1;i<60;i++){const result=await tick();assert.equal(result.seq,i+1)}
  match=await db.match.findUniqueOrThrow({where:{id}});assert.equal(match.last_seq,60n);
  const completed=await db.matchCycle.findUniqueOrThrow({where:{id:cycle1}});assert.equal(completed.status,'COMPLETED');
  const innings=await db.innings.findMany({where:{cycle_id:cycle1},orderBy:{innings_no:'asc'}});assert.equal(innings.length,2);assert.ok(innings.every(i=>i.legal_balls===30));
  for(const inning of innings){const overs=await db.over.findMany({where:{innings_id:inning.id},orderBy:{over_no:'asc'}});assert.equal(overs.length,5);assert.equal(new Set(overs.map(o=>o.bowler_id)).size,5);const lineup=await db.matchLineup.findMany({where:{cycle_id:cycle1,team_id:inning.bowling_team_id,bowling_order:{not:null}},orderBy:{bowling_order:'asc'}});assert.deepEqual(overs.map(o=>o.bowler_id),lineup.map(p=>p.player_id))}
  const active=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.notEqual(active.cycle_id,cycle1);
  const teams2=await db.matchCycleTeam.findMany({where:{cycle_id:active.cycle_id}});assert.equal(teams2.length,2);assert.notEqual(pair(teams1.map(t=>t.team_id)),pair(teams2.map(t=>t.team_id)));
  const card=await getScorecard(db,id,1);assert.equal(card.cycle.number,1);assert.ok(card.cycle.fixture.venue);assert.equal(card.innings.length,2);assert.ok(card.innings.every(i=>i.batting.length+i.yetToBat.length===11));
  const app=createApp({db,redis:{},jwtSecret:'test-secret-with-at-least-thirty-two-characters',authLimiter:async()=>({allowed:true})});
  const beforeHistory=await request(app).get(`/api/matches/${id}/history`);assert.equal(beforeHistory.body.matches[0].matchNumber,1);
  teamId=teams1[0].team_id;playerId=firstBatters[0].player_id;teamOriginal=await db.team.findUniqueOrThrow({where:{id:teamId}});playerOriginal=await db.player.findUniqueOrThrow({where:{id:playerId}});
  await db.team.update({where:{id:teamId},data:{name:'Renamed later'}});await db.player.update({where:{id:playerId},data:{name:'Player renamed later'}});
  const after=await getScorecard(db,id,1);assert.deepEqual(after.innings,card.innings);
  const afterHistory=await request(app).get(`/api/matches/${id}/history`);assert.deepEqual(afterHistory.body.matches[0].innings,beforeHistory.body.matches[0].innings);
  opts.makeBall=()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null});assert.equal((await tick()).seq,61);
 }finally{if(teamOriginal)await db.team.update({where:{id:teamId},data:{name:teamOriginal.name}});if(playerOriginal)await db.player.update({where:{id:playerId},data:{name:playerOriginal.name}});await db.$disconnect()}
});

test('legacy match remains intact until its transition to an opt-in fictional fixture',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='legacy-to-fiction-'+randomUUID(),random=seeded(73);let now=new Date(Date.now()+3000);
 const opts={matchId:id,now,intervalMs:2500,fictionalFixtures:false,random,makeBall:()=>({batRuns:1,extraRuns:0,extraType:null,wicketType:null})};
 try{
  await seedFictionalPool(db);await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});await simulatorTick(db,opts);
  const original=await db.match.findUniqueOrThrow({where:{id}}),first=await db.innings.findUniqueOrThrow({where:{id:original.current_innings_id}});assert.equal(await db.matchFixtureDetail.count({where:{cycle_id:first.cycle_id}}),0);
  for(let n=1;n<=12;n++){now=new Date(now.getTime()+2500);opts.now=now;if(n===12)opts.fictionalFixtures=true;assert.equal((await simulatorTick(db,opts)).seq,n)}
  const after=await db.match.findUniqueOrThrow({where:{id}}),next=await db.innings.findUniqueOrThrow({where:{id:after.current_innings_id}});assert.equal(after.last_seq,12n);assert.notEqual(next.cycle_id,first.cycle_id);assert.ok(await db.matchFixtureDetail.findUnique({where:{cycle_id:next.cycle_id}}));assert.equal(await db.matchLineup.count({where:{cycle_id:next.cycle_id}}),22);
  const legacy=await getScorecard(db,id,1);assert.equal(legacy.cycle.fixture,null);assert.equal(legacy.innings[0].battingTeam.name,'India');
 }finally{await db.$disconnect()}
});

test('contextual simulation commits valid deliveries using immutable skill and style snapshots',{skip:!simulationUrl},async()=>{
 const db=new PrismaClient({datasources:{db:{url:simulationUrl}}}),id='contextual-live-'+randomUUID(),random=seeded(8001);let now=new Date(Date.now()+3000);
 const opts={matchId:id,now,intervalMs:2500,fictionalFixtures:true,random};
 try{
  await seedFictionalPool(db);await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:5}});await simulatorTick(db,opts);
  let match=await db.match.findUniqueOrThrow({where:{id}}),inning=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});const firstCycle=inning.cycle_id;
  const snapshots=await db.matchLineup.findMany({where:{cycle_id:firstCycle}});assert.equal(snapshots.length,22);assert.ok(snapshots.every(p=>p.batting_style_snapshot&&p.bowling_style_snapshot));
  const savedBowler=snapshots.find(p=>p.team_id===inning.bowling_team_id&&p.player_id===inning.bowler_id),player=await db.player.findUniqueOrThrow({where:{id:savedBowler.player_id}});assert.equal(savedBowler.bowling_style_snapshot,player.bowling_style);assert.equal(savedBowler.bowling_skill_snapshot,player.bowling_skill);
  for(let n=1;n<=240;n++){now=new Date(now.getTime()+2500);opts.now=now;const result=await simulatorTick(db,opts);assert.equal(result.status,'committed');assert.equal(result.seq,n)}
  match=await db.match.findUniqueOrThrow({where:{id}});assert.equal(match.last_seq,240n);const balls=await db.ball.findMany({where:{match_id:id},orderBy:{seq:'asc'}});assert.equal(balls.length,240);assert.deepEqual(balls.map(b=>Number(b.seq)),Array.from({length:240},(_,i)=>i+1));
  assert.ok(balls.some(b=>!b.legal&&b.extra_type==='WIDE'));assert.ok(balls.some(b=>!b.legal&&b.extra_type==='NO_BALL'));assert.ok(balls.some(b=>b.wicket_type));assert.ok(balls.some(b=>b.bat_runs===4));assert.ok(balls.some(b=>b.bat_runs===6));
  const innings=await db.innings.findMany({where:{match_id:id}});assert.ok(innings.every(i=>i.legal_balls<=30&&i.wickets<=10));
  assert.equal(await db.commentary.count({where:{rel_ball_id:{match_id:id},source:'FALLBACK'}}),240);
 }finally{await db.$disconnect()}
});
