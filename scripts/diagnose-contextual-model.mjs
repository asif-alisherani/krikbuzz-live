// Synthetic local diagnostic, not validation against real cricket data.
import {generateFixtureBall} from '../server/src/scoring/contextual-delivery.js';
import {applyDelivery} from '../server/src/scoring/reducer.js';
const count=Number(process.argv[2]||5000);
if(!Number.isSafeInteger(count)||count<1||count>1000000)throw Error('Iterations must be an integer from 1 to 1000000');
let seed=913;const random=()=>((seed=seed*48271%2147483647)/2147483647);
const runs=[],wickets=[],deliveries=[];
for(let m=0;m<count;m++){
 let score={runs:0,wickets:0,legalBalls:0,oversLimit:5,target:null},over={runs:0,legalBalls:0},n=0;
 for(;;){
  const ball=generateFixtureBall({batter:{battingSkill:75,aggression:65,consistency:70},bowler:{bowlingSkill:70,bowlingStyle:'RIGHT_ARM_FAST'},pitch:'BALANCED',score},random);
  const result=applyDelivery(score,over,ball);n++;score={...score,...result.score};
  if(result.inningsComplete)break;
  over=result.over.status==='COMPLETE'?{runs:0,legalBalls:0}:{runs:result.over.runs,legalBalls:result.over.legalBalls};
 }
 runs.push(score.runs);wickets.push(score.wickets);deliveries.push(n);
}
runs.sort((a,b)=>a-b);const average=values=>Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(2));
const percentile=q=>runs[Math.min(runs.length-1,Math.floor(runs.length*q))];
console.log(JSON.stringify({iterations:count,description:'Synthetic five-over innings; fixed player ratings and balanced pitch; heuristic is not calibrated to real cricket',meanRuns:average(runs),medianRuns:percentile(.5),p10Runs:percentile(.1),p90Runs:percentile(.9),meanWickets:average(wickets),meanDeliveries:average(deliveries)},null,2));
