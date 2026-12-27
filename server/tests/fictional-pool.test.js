import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {fictionalPool,seedFictionalPool} from '../src/fixtures/fictional-pool.js';
import {simulatorTick} from '../src/simulator/engine.js';
import {randomUUID} from 'node:crypto';
const url=process.env.TEST_DATABASE_URL;

test('fictional seed definition has stable unique identities, valid badges and balanced squads',()=>{
 const a=fictionalPool(),b=fictionalPool();assert.deepEqual(a,b);assert.equal(a.teams.length,10);assert.equal(a.players.length,180);
 assert.equal(new Set(a.teams.map(t=>t.id)).size,10);assert.equal(new Set(a.players.map(p=>p.id)).size,180);assert.equal(new Set(a.players.map(p=>p.name)).size,180);
 for(const team of a.teams){const players=a.players.filter(p=>p.team_id===team.id);assert.equal(players.length,18);assert.deepEqual(['BATTER','BOWLER','ALL_ROUNDER','WICKETKEEPER'].map(role=>players.filter(p=>p.role===role).length),[6,5,4,3]);assert.equal(new Set(players.map(p=>p.jersey_number)).size,18);assert.match(team.logo_url,/^\/teams\/[a-z]+\.svg$/);for(const p of players)for(const field of ['batting_skill','bowling_skill','fielding_skill','aggression','consistency'])assert.ok(p[field]>=0&&p[field]<=100)}
});

test('fictional pool seed is idempotent, preserves legacy and edited records, and respects database checks',{skip:!url},async()=>{
 const db=new PrismaClient({datasources:{db:{url}}});const definition=fictionalPool(),teamId=definition.teams[0].id;let original;
 try{
  const before=await db.team.findUnique({where:{id:'11111111-1111-4111-8111-111111111111'}});assert.ok(before,'legacy demo seed required');
  assert.deepEqual(await seedFictionalPool(db),{teams:10,players:180});
  const first=await db.player.findMany({where:{id:{in:definition.players.map(p=>p.id)}},orderBy:{id:'asc'}});
  assert.equal(first.length,180);assert.deepEqual(await seedFictionalPool(db),{teams:10,players:180});
  const second=await db.player.findMany({where:{id:{in:definition.players.map(p=>p.id)}},orderBy:{id:'asc'}});assert.deepEqual(first,second);
  const legacy=await db.team.findUnique({where:{id:before.id}});assert.deepEqual(legacy,before);
  const current=await db.team.findUniqueOrThrow({where:{id:teamId}});original=current.description;
  await db.team.update({where:{id:teamId},data:{description:'Local editorial change'}});await seedFictionalPool(db);assert.equal((await db.team.findUniqueOrThrow({where:{id:teamId}})).description,'Local editorial change');
  await assert.rejects(db.player.update({where:{id:first[0].id},data:{batting_skill:101}}));
  const id='pool-legacy-regression-'+randomUUID();await db.match.create({data:{id,team_a_id:'11111111-1111-4111-8111-111111111111',team_b_id:'22222222-2222-4222-8222-222222222222',overs_limit:1}});
  assert.equal((await simulatorTick(db,{matchId:id,now:new Date()})).status,'initialized');
  const match=await db.match.findUniqueOrThrow({where:{id}});const innings=await db.innings.findUniqueOrThrow({where:{id:match.current_innings_id}});assert.equal(innings.batting_team_id,before.id);
 }finally{if(original!==undefined)await db.team.update({where:{id:teamId},data:{description:original}});await db.$disconnect()}
});
