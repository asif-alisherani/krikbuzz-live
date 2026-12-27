import {test} from 'node:test';import assert from 'node:assert/strict';import {applyDelivery,oversString,runRate,bucketForRuns,predictionPoints,chaseResult} from '../src/scoring/reducer.js';
const initial=()=>({score:{runs:0,wickets:0,legalBalls:0,oversLimit:5,target:null},over:{runs:0,legalBalls:0,status:'OPEN'}});
const ball=(batRuns=0,extraRuns=0,extraType=null,wicketType=null)=>({batRuns,extraRuns,extraType,wicketType});
test('legal deliveries update score, overs and rate without mutating input',()=>{let s=initial(),r=applyDelivery(s.score,s.over,ball(4));assert.deepEqual([r.score.runs,r.score.legalBalls,oversString(r.score.legalBalls),runRate(r.score.runs,r.score.legalBalls)],[4,1,'0.1',24]);assert.equal(s.score.runs,0);assert.equal(runRate(0,0),0)});
test('wide and no-ball do not advance legal ball slots; extras count',()=>{let s=initial(),a=applyDelivery(s.score,s.over,ball(0,1,'WIDE')),b=applyDelivery(a.score,a.over,ball(4,1,'NO_BALL')),c=applyDelivery(b.score,b.over,ball(1));assert.deepEqual([a.event.ballInOver,b.event.ballInOver,c.event.ballInOver],[1,1,1]);assert.equal(c.score.runs,7);assert.equal(c.score.legalBalls,1);assert.equal(c.over.runs,7)});
test('complete over settles bucket including extras',()=>{let s=initial();s=applyDelivery(s.score,s.over,ball(0,1,'WIDE'));for(let i=0;i<6;i++)s=applyDelivery(s.score,s.over,ball(i===0?4:0));assert.equal(s.over.status,'COMPLETE');assert.equal(s.over.actualBucket,'0-5');assert.equal(s.score.legalBalls,6)});
test('all out and successful chase void partial overs',()=>{let s=initial();s.score.wickets=9;let out=applyDelivery(s.score,s.over,ball(0,0,null,'BOWLED'));assert.equal(out.inningsComplete,true);assert.equal(out.over.status,'VOID');let chase=initial();chase.score.target=4;let win=applyDelivery(chase.score,chase.over,ball(4));assert.equal(win.chaseWon,true);assert.equal(win.over.status,'VOID')});
test('completed sixth legal ball is settled even when innings ends',()=>{let s=initial();s.score.oversLimit=1;for(let i=0;i<6;i++)s=applyDelivery(s.score,s.over,ball(1));assert.equal(s.inningsComplete,true);assert.equal(s.over.status,'COMPLETE');assert.equal(s.over.actualBucket,'6-10')});
test('bucket scoring and result matrix',()=>{assert.deepEqual([0,5,6,10,11].map(bucketForRuns),['0-5','0-5','6-10','6-10','11+']);const buckets=['0-5','6-10','11+'];assert.deepEqual(buckets.map(a=>buckets.map(b=>predictionPoints(a,b))),[[10,3,0],[3,10,3],[0,3,10]]);assert.equal(chaseResult(42,42,43,true),'TIE');assert.equal(chaseResult(42,43,43,false),'CHASING_TEAM_WINS');assert.equal(chaseResult(42,40,43,true),'FIRST_TEAM_WINS');assert.equal(chaseResult(42,40,43,false),null)});
test('invalid balls and completed innings are rejected',()=>{let s=initial();for(const b of [ball(0,0,'WIDE'),ball(1,1,'WIDE'),ball(0,2,'NO_BALL'),ball(0,1,null),ball(0,1,'NO_BALL','CAUGHT'),ball(5),ball(0,0,null,'RUN_OUT')])assert.throws(()=>applyDelivery(s.score,s.over,b));s.score.legalBalls=30;assert.throws(()=>applyDelivery(s.score,s.over,ball()))});

test('scoring invariants hold through deterministic mixed-delivery innings',()=>{
 let seed=0x5eeda11;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(let innings=0;innings<150;innings++){
  let state={score:{runs:0,wickets:0,legalBalls:0,oversLimit:3,target:null},over:{runs:0,legalBalls:0,status:'OPEN'}},runs=0,legal=0,wickets=0,overRuns=0,overLegal=0,done=false;
  for(let n=0;n<200&&!done;n++){
   const choice=Math.floor(rand()*10),delivery=choice===0?ball(0,1,'WIDE'):choice===1?ball(4,1,'NO_BALL'):choice===2?ball(0,0,null,'BOWLED'):ball([0,1,2,3,4,6][Math.floor(rand()*6)]);
   const result=applyDelivery(state.score,state.over,delivery),isLegal=delivery.extraType===null;
   runs+=delivery.batRuns+delivery.extraRuns;overRuns+=delivery.batRuns+delivery.extraRuns;legal+=Number(isLegal);overLegal+=Number(isLegal);wickets+=Number(!!delivery.wicketType);
   assert.deepEqual([result.score.runs,result.score.legalBalls,result.score.wickets],[runs,legal,wickets]);
   assert.deepEqual([result.over.runs,result.over.legalBalls],[overRuns,overLegal]);
   assert.equal(result.event.ballInOver,isLegal?overLegal:overLegal+1);
   if(result.over.status==='COMPLETE'){assert.equal(result.over.actualBucket,bucketForRuns(overRuns));overRuns=0;overLegal=0;result.over={runs:0,legalBalls:0,status:'OPEN'}}
   done=result.inningsComplete;state=result;
  }
  assert.equal(done,true,'finite innings must reach all-out or overs limit');assert.ok(legal<=18&&wickets<=10);
 }
});
