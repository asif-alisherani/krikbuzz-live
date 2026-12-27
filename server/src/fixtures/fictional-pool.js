import {createHash} from 'node:crypto';

// Original, fictional branding and identities. This pool is not an actual cricket feed.
const TEAMS=[
 ['Jaipur Royals','JPR','Jaipur','#8d3b45','#f0c68c'],['Mumbai Mavericks','MUM','Mumbai','#3c5f9a','#f5bd4f'],
 ['Delhi Dragons','DEL','Delhi','#892b3f','#ecd4bd'],['Chennai Cyclones','CHN','Chennai','#bd8e28','#f6edca'],
 ['Bengaluru Blazers','BLR','Bengaluru','#914035','#f1c28f'],['Kolkata Knights','KOL','Kolkata','#674f92','#e5d6a7'],
 ['Hyderabad Hawks','HYD','Hyderabad','#b05c28','#f3e0bd'],['Punjab Panthers','PUN','Mohali','#ad4650','#e5dace'],
 ['Lucknow Legends','LKO','Lucknow','#408079','#f0e0ae'],['Ahmedabad Aces','AHM','Ahmedabad','#276c73','#e2d3ac']
];
const FIRST=['Aarav','Vihaan','Arnav','Kabir','Reyansh','Ishaan','Ayaan','Rohan','Dev','Aditya','Kiaan','Nikhil','Arjun','Samarth','Ritvik','Dhruv','Krish','Manav','Neel','Vivaan','Samar','Yuvan','Rudra','Kunal','Rishabh','Laksh','Pranav','Tarun','Harsh','Ved'];
const LAST=['Rathore','Menon','Kapoor','Vyas','Bedi','Kulkarni','Deshmukh','Sarin','Rana','Shetty','Pillai','Sethi'];
const BOWLING=['RIGHT_ARM_FAST','RIGHT_ARM_MEDIUM','LEFT_ARM_FAST','LEFT_ARM_MEDIUM','OFF_SPIN','LEG_SPIN','LEFT_ARM_SPIN'];
function stableId(key){const b=createHash('sha256').update(`krikbuzz-fictional-pool-v1:${key}`).digest().subarray(0,16);b[6]=(b[6]&15)|0x50;b[8]=(b[8]&63)|0x80;const h=b.toString('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`}
function ratings(key){const b=createHash('sha256').update(`krikbuzz-ratings-v1:${key}`).digest();return Array.from({length:5},(_,i)=>58+b[i]%36)}
export function fictionalPool(){
 const teams=[],players=[];
 TEAMS.forEach(([name,code,city,primary,secondary],t)=>{
  const id=stableId(`team:${code}`);teams.push({id,name,short_name:code,city,logo_url:`/teams/${code.toLowerCase()}.svg`,jersey_primary:primary,jersey_secondary:secondary,description:`${name} are a fictional ${city} team in the simulated Krikbuzz competition.`,is_active:true,is_fictional_pool:true});
  for(let i=0;i<18;i++){
   const number=t*18+i,role=i<6?'BATTER':i<11?'BOWLER':i<15?'ALL_ROUNDER':'WICKETKEEPER',r=ratings(`${code}:${i+1}`);
   players.push({id:stableId(`player:${code}:${i+1}`),team_id:id,name:`${FIRST[number%FIRST.length]} ${LAST[Math.floor(number/FIRST.length)]}`,batting_order:i+1,avatar_url:'/players/default.svg',jersey_number:i+1,role,batting_style:number%4===0?'LEFT_HANDED':'RIGHT_HANDED',bowling_style:role==='BOWLER'||role==='ALL_ROUNDER'?BOWLING[(t+i)%BOWLING.length]:'NONE',batting_skill:r[0],bowling_skill:r[1],fielding_skill:r[2],aggression:r[3],consistency:r[4],is_active:true});
  }
 });return {teams,players};
}
/** Insert missing deterministic identities; never overwrite edited or legacy records. */
export async function seedFictionalPool(db){
 const pool=fictionalPool();
 return db.$transaction(async tx=>{
  await tx.team.createMany({data:pool.teams,skipDuplicates:true});
  const teams=await tx.team.findMany({where:{id:{in:pool.teams.map(t=>t.id)}},select:{id:true,short_name:true,is_fictional_pool:true}});
  const teamMap=new Map(teams.map(t=>[t.id,t]));
  if(pool.teams.some(t=>teamMap.get(t.id)?.short_name!==t.short_name||!teamMap.get(t.id)?.is_fictional_pool))throw Error('Fictional team identity conflict; no seed rows committed');
  await tx.player.createMany({data:pool.players,skipDuplicates:true});
  const players=await tx.player.findMany({where:{id:{in:pool.players.map(p=>p.id)}},select:{id:true,team_id:true,batting_order:true}});
  const playerMap=new Map(players.map(p=>[p.id,p]));
  if(pool.players.some(p=>playerMap.get(p.id)?.team_id!==p.team_id||playerMap.get(p.id)?.batting_order!==p.batting_order))throw Error('Fictional player identity conflict; no seed rows committed');
  return {teams:teams.length,players:players.length};
 },{timeout:30000});
}
