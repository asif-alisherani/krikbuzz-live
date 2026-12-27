import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {fictionalPool,seedFictionalPool} from '../src/fixtures/fictional-pool.js';
import {planFixture,saveFixture,assertFixtureReadiness} from '../src/fixtures/fixture-planner.js';
const url=process.env.TEST_DATABASE_URL;
const seeded=(seed=1)=>()=>((seed=(seed*48271)%2147483647)/2147483647);
const key=ids=>[...ids].sort().join(':');

test('fixture planner selects balanced XIs, distinct teams and a non-repeating pairing',()=>{
 const {teams,players}=fictionalPool();let previous=null;const r=seeded(23);
 for(let i=0;i<100;i++){
  const plan=planFixture({teams,players,previousPair:previous,random:r}),ids=plan.teams.map(t=>t.teamId);
  assert.equal(new Set(ids).size,2);if(previous)assert.notEqual(key(ids),key(previous));
  assert.ok(ids.includes(plan.tossWinnerId));assert.ok(ids.includes(plan.batsFirstTeamId));assert.equal(plan.tossDecision==='BAT',plan.tossWinnerId===plan.batsFirstTeamId);
  for(const squad of plan.teams){const selected=squad.players.map(id=>players.find(p=>p.id===id));assert.equal(new Set(squad.players).size,11);assert.equal(selected.filter(p=>p.role==='BATTER').length,4);assert.equal(selected.filter(p=>p.role==='BOWLER').length,4);assert.equal(selected.filter(p=>p.role==='ALL_ROUNDER').length,2);assert.equal(selected.filter(p=>p.role==='WICKETKEEPER').length,1);assert.equal(new Set(squad.bowling).size,5);assert.ok(squad.bowling.every(id=>selected.find(p=>p.id===id).bowling_style!=='NONE'));assert.notEqual(squad.captainId,squad.viceCaptainId)}previous=ids;
 }
 assert.throws(()=>planFixture({teams:teams.slice(0,2),players,previousPair:teams.slice(0,2).map(t=>t.id),random:seeded(5)}),/non-repeating/);
 assert.throws(()=>planFixture({teams,players:[],random:seeded(5)}),/non-repeating/);
 assert.throws(()=>planFixture({teams,players,random:()=>1}),/random/);
});

test('fixture save is atomic, snapshots are immutable, and repeat pairs are rejected',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}}),id='fixture-test-'+randomUUID();
 try{
  await seedFictionalPool(db);
  const teams=await db.team.findMany({where:{is_fictional_pool:true}}),players=await db.player.findMany({where:{team_id:{in:teams.map(t=>t.id)}}});
  const plan=planFixture({teams,players,random:seeded(99)});
  await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222'}});
  assert.equal(await assertFixtureReadiness(db,id),true);await db.match.update({where:{id},data:{overs_limit:6}});await assert.rejects(assertFixtureReadiness(db,id),/at most five overs/);await db.match.update({where:{id},data:{overs_limit:5}});
  const cycle=await db.matchCycle.create({data:{match_id:id,cycle_no:1,overs_limit:5,status:'SCHEDULED'}});
  const results=await Promise.allSettled([saveFixture(db,cycle.id,plan),saveFixture(db,cycle.id,plan)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.filter(x=>x.status==='rejected').length,1);
  const snapshots=await db.matchCycleTeam.findMany({where:{cycle_id:cycle.id}}),lineups=await db.matchLineup.findMany({where:{cycle_id:cycle.id}});assert.equal(snapshots.length,2);assert.equal(lineups.length,22);
  for(const s of snapshots){const xi=lineups.filter(p=>p.team_id===s.team_id);assert.equal(xi.length,11);assert.equal(xi.filter(p=>p.bowling_order!==null).length,5);assert.equal(xi.filter(p=>p.is_captain).length,1);assert.equal(xi.filter(p=>p.is_vice_captain).length,1)}
  await assert.rejects(db.matchLineup.update({where:{cycle_id_team_id_batting_order:{cycle_id:cycle.id,team_id:lineups[0].team_id,batting_order:lineups[0].batting_order}},data:{player_name_snapshot:'Changed'}}));
  await assert.rejects(db.matchFixtureDetail.delete({where:{cycle_id:cycle.id}}));
  const next=await db.matchCycle.create({data:{match_id:id,cycle_no:2,overs_limit:5,status:'SCHEDULED'}});
  await assert.rejects(saveFixture(db,next.id,plan),/cannot repeat/);assert.equal(await db.matchCycleTeam.count({where:{cycle_id:next.id}}),0);
  const another=planFixture({teams,players,previousPair:plan.teams.map(t=>t.teamId),random:seeded(32)});await saveFixture(db,next.id,another);assert.equal(await db.matchLineup.count({where:{cycle_id:next.id}}),22);
 }finally{await db.$disconnect()}
});
