import {Prisma} from '@prisma/client';

export const PITCHES=['BALANCED','BATTING_FRIENDLY','PACE_FRIENDLY','SPIN_FRIENDLY','SLOW'];
export const VENUES=['Jaipur Cricket Arena','Mumbai Harbour Ground','Delhi Riverside Stadium','Chennai Coast Oval','Bengaluru Garden Ground','Kolkata Lakeside Park','Hyderabad Fort Arena','Punjab River Ground','Lucknow Central Oval','Ahmedabad Heritage Stadium'];
const pairKey=(a,b)=>[a,b].sort().join(':');
function draw(random,length){const value=random();if(!Number.isFinite(value)||value<0||value>=1||length<1)throw Error('Invalid fixture random source');return Math.floor(value*length)}
function shuffled(values,random){const result=[...values];for(let i=result.length-1;i>0;i--){const j=draw(random,i+1);[result[i],result[j]]=[result[j],result[i]]}return result}
const validRating=value=>Number.isInteger(value)&&value>=0&&value<=100;
const eligible=p=>p.is_active&&['batting_skill','bowling_skill','fielding_skill','aggression','consistency'].every(k=>validRating(p[k]));
function squadFor(team,players,random){
 const roster=players.filter(p=>p.team_id===team.id&&eligible(p));
 const byRole=role=>shuffled(roster.filter(p=>p.role===role),random);
 const [batters,bowlers,allrounders,keepers]=['BATTER','BOWLER','ALL_ROUNDER','WICKETKEEPER'].map(byRole);
 if(batters.length<4||bowlers.filter(p=>p.bowling_style&&p.bowling_style!=='NONE').length<4||allrounders.filter(p=>p.bowling_style&&p.bowling_style!=='NONE').length<2||keepers.length<1)return null;
 const selected=[...batters.slice(0,4),keepers[0],...allrounders.filter(p=>p.bowling_style&&p.bowling_style!=='NONE').slice(0,2),...bowlers.filter(p=>p.bowling_style&&p.bowling_style!=='NONE').slice(0,4)];
 if(new Set(selected.map(p=>p.id)).size!==11)return null;
 const bowling=shuffled(selected.filter(p=>p.bowling_style&&p.bowling_style!=='NONE'),random).slice(0,5).map(p=>p.id);
 const leaders=shuffled(selected,random);
 return {teamId:team.id,players:selected.map(p=>p.id),bowling,captainId:leaders[0].id,viceCaptainId:leaders[1].id};
}
/** In-memory candidate; it does not alter any match or simulator state. */
export function planFixture({teams,players,previousPair=null,random=Math.random}){
 if(!Array.isArray(teams)||!Array.isArray(players)||typeof random!=='function')throw Error('Invalid fixture source');
 const sorted=teams.filter(t=>t.is_active&&t.is_fictional_pool).sort((a,b)=>a.id.localeCompare(b.id));
 const valid=[];for(const team of sorted){const squad=squadFor(team,players,random);if(squad)valid.push(squad)}
 const previous=previousPair?.length===2?pairKey(previousPair[0],previousPair[1]):null,pairs=[];
 for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++)if(pairKey(valid[i].teamId,valid[j].teamId)!==previous)pairs.push([valid[i],valid[j]]);
 if(!pairs.length){const error=Error('No eligible non-repeating team pairing');error.code='FIXTURE_POOL_UNAVAILABLE';throw error}
 const selected=shuffled(pairs[draw(random,pairs.length)],random),tossWinner=selected[draw(random,2)].teamId,tossDecision=draw(random,2)===0?'BAT':'BOWL';
 const batsFirst=tossDecision==='BAT'?tossWinner:selected.find(x=>x.teamId!==tossWinner).teamId;
 return {teams:selected,venue:VENUES[draw(random,VENUES.length)],pitch:PITCHES[draw(random,PITCHES.length)],tossWinnerId:tossWinner,tossDecision,batsFirstTeamId:batsFirst};
}
/** Persist only on a scheduled, empty cycle. The caller must explicitly invoke this
 * staging function; it is not connected to the live simulator. */
export async function saveFixtureTx(tx,cycleId,plan){
 if(!plan||!Array.isArray(plan.teams)||plan.teams.length!==2||!VENUES.includes(plan.venue)||!PITCHES.includes(plan.pitch)||!['BAT','BOWL'].includes(plan.tossDecision))throw Error('Invalid fixture plan');
 const [a,b]=plan.teams,teamIds=[a.teamId,b.teamId];
 if(teamIds.some(x=>typeof x!=='string')||new Set(teamIds).size!==2||!teamIds.includes(plan.tossWinnerId)||!teamIds.includes(plan.batsFirstTeamId)||(plan.tossDecision==='BAT')!==(plan.tossWinnerId===plan.batsFirstTeamId))throw Error('Invalid fixture teams or toss');
 for(const s of plan.teams){if(!Array.isArray(s.players)||s.players.length!==11||new Set(s.players).size!==11||!Array.isArray(s.bowling)||s.bowling.length!==5||new Set(s.bowling).size!==5||s.bowling.some(x=>!s.players.includes(x))||!s.players.includes(s.captainId)||!s.players.includes(s.viceCaptainId)||s.captainId===s.viceCaptainId)throw Error('Invalid playing XI');}
 const ids=plan.teams.flatMap(s=>s.players);if(new Set(ids).size!==22)throw Error('A player cannot represent both teams');
 {
  const pre=await tx.matchCycle.findUnique({where:{id:cycleId},select:{match_id:true}});if(!pre)throw Error('Fixture requires a scheduled cycle');
  await tx.$queryRaw`SELECT id FROM matches WHERE id=${pre.match_id} FOR UPDATE`;
  const rows=await tx.$queryRaw`SELECT id,match_id,cycle_no,status FROM match_cycles WHERE id=${cycleId}::uuid FOR UPDATE`;const cycle=rows[0];
  if(!cycle||cycle.status!=='SCHEDULED')throw Error('Fixture requires a scheduled cycle');
  if(await tx.matchCycle.findFirst({where:{match_id:cycle.match_id,cycle_no:{gt:cycle.cycle_no}},select:{id:true}}))throw Error('Fixture cycle is not the latest cycle');
  if(await tx.innings.count({where:{cycle_id:cycleId}})||await tx.matchFixtureDetail.findUnique({where:{cycle_id:cycleId}}))throw Error('Fixture already started or assigned');
  const previous=await tx.matchCycle.findFirst({where:{match_id:cycle.match_id,cycle_no:{lt:cycle.cycle_no}},orderBy:{cycle_no:'desc'},select:{id:true}});
  if(previous){let previousTeams=await tx.matchCycleTeam.findMany({where:{cycle_id:previous.id},select:{team_id:true}});if(previousTeams.length!==2){const i=await tx.innings.findFirst({where:{cycle_id:previous.id},orderBy:{innings_no:'asc'},select:{batting_team_id:true,bowling_team_id:true}});previousTeams=i?[{team_id:i.batting_team_id},{team_id:i.bowling_team_id}]:[]}if(previousTeams.length===2&&pairKey(...previousTeams.map(t=>t.team_id))===pairKey(...teamIds))throw Error('Consecutive matches cannot repeat the same pairing')}
  // Lock participating records in deterministic order so status/ownership cannot change during validation.
  await tx.$queryRaw`SELECT id FROM teams WHERE id IN (${Prisma.join([...teamIds].sort().map(id=>Prisma.sql`${id}::uuid`))}) ORDER BY id FOR SHARE`;
  await tx.$queryRaw`SELECT id FROM players WHERE id IN (${Prisma.join([...ids].sort().map(id=>Prisma.sql`${id}::uuid`))}) ORDER BY id FOR SHARE`;
  const teams=await tx.team.findMany({where:{id:{in:teamIds},is_active:true,is_fictional_pool:true}}),players=await tx.player.findMany({where:{id:{in:ids},is_active:true}}),teamMap=new Map(teams.map(x=>[x.id,x])),playerMap=new Map(players.map(x=>[x.id,x]));
  if(teams.length!==2||players.length!==22)throw Error('A team or player is unavailable');
  for(const squad of plan.teams){const roster=squad.players.map(id=>playerMap.get(id));if(roster.some(p=>!p||p.team_id!==squad.teamId||!eligible(p))||['BATTER','BOWLER','ALL_ROUNDER','WICKETKEEPER'].some((role,i)=>roster.filter(p=>p?.role===role).length<[4,4,2,1][i])||squad.bowling.some(id=>!playerMap.get(id)?.bowling_style||playerMap.get(id).bowling_style==='NONE'))throw Error('Playing XI has invalid player ownership or composition')}
  await tx.matchCycleTeam.createMany({data:plan.teams.map((squad,i)=>{const team=teamMap.get(squad.teamId);return {cycle_id:cycleId,team_id:team.id,side:i+1,bats_first:team.id===plan.batsFirstTeamId,team_name_snapshot:team.name,short_name_snapshot:team.short_name,logo_url_snapshot:team.logo_url}})});
  await tx.matchFixtureDetail.create({data:{cycle_id:cycleId,venue:plan.venue,pitch:plan.pitch,toss_winner_id:plan.tossWinnerId,toss_decision:plan.tossDecision}});
  const lineups=plan.teams.flatMap(squad=>squad.players.map((id,i)=>{const p=playerMap.get(id),bowling=squad.bowling.indexOf(p.id);return {cycle_id:cycleId,team_id:squad.teamId,player_id:p.id,batting_order:i+1,bowling_order:bowling<0?null:bowling+1,is_captain:p.id===squad.captainId,is_vice_captain:p.id===squad.viceCaptainId,player_name_snapshot:p.name,player_role_snapshot:p.role,batting_style_snapshot:p.batting_style,bowling_style_snapshot:p.bowling_style,jersey_number_snapshot:p.jersey_number,batting_skill_snapshot:p.batting_skill,bowling_skill_snapshot:p.bowling_skill,fielding_skill_snapshot:p.fielding_skill,aggression_snapshot:p.aggression,consistency_snapshot:p.consistency}}));
  await tx.matchLineup.createMany({data:lineups});
  return {cycleId,teamIds};
 }
}
export async function saveFixture(db,cycleId,plan){return db.$transaction(tx=>saveFixtureTx(tx,cycleId,plan),{timeout:30000})}
/** Refuse to start an opted-in worker if the current pool cannot sustain rotation.
 * This is a startup check, not a guarantee against later administrative changes. */
export async function assertFixtureReadiness(db,matchId){
 const match=await db.match.findUnique({where:{id:matchId},select:{id:true,overs_limit:true,team_a_id:true,team_b_id:true}});
 if(!match)throw Error('Demo match not seeded');
 if(match.overs_limit>5)throw Error('Fictional fixture mode requires at most five overs per innings');
 const teams=await db.team.findMany({where:{is_active:true,is_fictional_pool:true}}),players=await db.player.findMany({where:{team_id:{in:teams.map(t=>t.id)},is_active:true}});
 const first=planFixture({teams,players,previousPair:[match.team_a_id,match.team_b_id]});
 planFixture({teams,players,previousPair:first.teams.map(t=>t.teamId)});
 return true;
}
