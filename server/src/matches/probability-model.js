import {generateFixtureBall} from '../scoring/contextual-delivery.js';
// Deterministic sampling for reproducibility, not a cryptographic random source.
function rngFor(text){let h=2166136261;for(const c of text){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}let state=h>>>0||1;return()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296}}
function legacyBall(random){const n=random();if(n<.04)return {batRuns:0,extraRuns:1,extraType:'WIDE'};if(n<.06)return {batRuns:0,extraRuns:1,extraType:'NO_BALL'};if(n<.12)return {batRuns:0,extraRuns:0,wicketType:'CAUGHT'};return {batRuns:n<.42?0:n<.68?1:n<.78?2:n<.80?3:n<.95?4:6,extraRuns:0}}
const done=(s,limit,target)=>s.wickets>=10||s.legalBalls>=limit*6||target!==null&&s.runs>=target;
function simulateInnings(initial,limit,target,model,random){const s={...initial};let draws=0;while(!done(s,limit,target)){if(++draws>1000)throw Error('Simulation exceeded delivery bound');const ball=model?generateFixtureBall({batter:model.batter,bowler:model.bowler,pitch:model.pitch,score:{...s,oversLimit:limit,target}},random):legacyBall(random);s.runs+=ball.batRuns+ball.extraRuns;if(ball.wicketType)s.wickets++;if(!ball.extraType)s.legalBalls++}return s.runs}
/** Fixed bounded independent rollouts of a simplified simulated match, not real-world odds. */
export function estimateWin({inningsNo,runs,wickets,legalBalls,oversLimit,target,firstModel=null,secondModel=null,seed},samples=512){
 if(![1,2].includes(inningsNo)||!Number.isInteger(oversLimit)||oversLimit<1||oversLimit>5||!Number.isInteger(runs)||runs<0||!Number.isInteger(wickets)||wickets<0||wickets>10||!Number.isInteger(legalBalls)||legalBalls<0||legalBalls>oversLimit*6||inningsNo===1&&target!==null||inningsNo===2&&(!Number.isInteger(target)||target<1)||typeof seed!=='string'||!Number.isInteger(samples)||samples<1||samples>20000)throw Error('Invalid estimate input');
 const random=rngFor(seed),count={first:0,second:0,tie:0};for(let n=0;n<samples;n++){
  let chase,goal;if(inningsNo===1){const first=simulateInnings({runs,wickets,legalBalls},oversLimit,null,firstModel,random);goal=first+1;chase=simulateInnings({runs:0,wickets:0,legalBalls:0},oversLimit,goal,secondModel,random)}else{goal=target;chase=simulateInnings({runs,wickets,legalBalls},oversLimit,goal,secondModel,random)}
  if(chase>=goal)count.second++;else if(chase===goal-1)count.tie++;else count.first++;
 }
 // Largest remainder yields percentages with one decimal that sum to exactly 100.0.
 const keys=['first','second','tie'],units=keys.map(k=>count[k]*1000/samples),rounded=units.map(Math.floor);let remaining=1000-rounded.reduce((a,b)=>a+b,0);const order=keys.map((_,i)=>i).sort((a,b)=>(units[b]-rounded[b])-(units[a]-rounded[a])||a-b);for(let i=0;i<remaining;i++)rounded[order[i]]++;
 return {firstPercent:rounded[0]/10,secondPercent:rounded[1]/10,tiePercent:rounded[2]/10,samples};
}
