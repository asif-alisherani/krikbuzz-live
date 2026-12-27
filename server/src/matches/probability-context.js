// Use only fixture and lineup snapshots saved at the start of the simulated cycle.
const average=(rows,key)=>Math.round(rows.reduce((sum,p)=>sum+p[key],0)/rows.length);
function model(batters,bowlers,pitch){return {pitch,batter:{battingSkill:average(batters,'batting_skill_snapshot'),aggression:average(batters,'aggression_snapshot'),consistency:average(batters,'consistency_snapshot')},bowler:{bowlingSkill:average(bowlers,'bowling_skill_snapshot'),bowlingStyle:''}}}
export function probabilityModels(fixture,lineups,teamIds){
 if(!fixture)return {firstModel:null,secondModel:null,modelKind:'legacy-generic'};
 const a=lineups.filter(p=>p.team_id===teamIds[0]),b=lineups.filter(p=>p.team_id===teamIds[1]),ab=a.filter(p=>p.bowling_order!==null),bb=b.filter(p=>p.bowling_order!==null);
 if(a.length!==11||b.length!==11||ab.length!==5||bb.length!==5)return null;
 return {firstModel:model(a,bb,fixture.pitch),secondModel:model(b,ab,fixture.pitch),modelKind:'fictional-team-average'};
}
