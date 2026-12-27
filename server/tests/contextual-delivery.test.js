import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureDeliveryWeights,generateFixtureBall} from '../src/scoring/contextual-delivery.js';
import {applyDelivery} from '../src/scoring/reducer.js';
const seed=(s=72)=>()=>((s=(s*48271)%2147483647)/2147483647);
const context=(changes={})=>({batter:{battingSkill:75,aggression:65,consistency:70},bowler:{bowlingSkill:70,bowlingStyle:'RIGHT_ARM_FAST'},pitch:'BALANCED',score:{runs:25,wickets:2,legalBalls:18,oversLimit:5,target:null},...changes});

test('contextual weights are normalized, positive and change with skills, pitch and match pressure',()=>{
 const c=context(),w=fixtureDeliveryWeights(c);assert.ok(Math.abs(Object.values(w).reduce((a,b)=>a+b,0)-1)<1e-12);assert.ok(Object.values(w).every(x=>x>0&&x<1));
 const strong=fixtureDeliveryWeights(context({batter:{battingSkill:95,aggression:65,consistency:70}})),weak=fixtureDeliveryWeights(context({batter:{battingSkill:35,aggression:65,consistency:70}}));assert.ok(strong.FOUR+strong.SIX>weak.FOUR+weak.SIX);assert.ok(strong.WICKET<weak.WICKET);
 const highPressure=fixtureDeliveryWeights(context({score:{runs:15,wickets:2,legalBalls:18,oversLimit:5,target:60}})),lowPressure=fixtureDeliveryWeights(context({score:{runs:45,wickets:2,legalBalls:18,oversLimit:5,target:50}}));assert.ok(highPressure.FOUR+highPressure.SIX>lowPressure.FOUR+lowPressure.SIX);
 const pace=fixtureDeliveryWeights(context({pitch:'PACE_FRIENDLY'})),spin=fixtureDeliveryWeights(context({pitch:'SPIN_FRIENDLY'}));assert.ok(pace.WICKET>spin.WICKET);
 assert.deepEqual(fixtureDeliveryWeights(context({pitch:'PACE_FRIENDLY',bowler:{bowlingSkill:70,bowlingStyle:null}})),fixtureDeliveryWeights(context({pitch:'BALANCED',bowler:{bowlingSkill:70,bowlingStyle:null}})));
 assert.throws(()=>fixtureDeliveryWeights(context({score:{runs:60,wickets:1,legalBalls:30,oversLimit:5,target:61}})),/innings/);assert.throws(()=>generateFixtureBall(c,()=>1),/random/);
});

test('every weighted outcome is valid under the existing cricket reducer',()=>{
 const c=context(),weights=fixtureDeliveryWeights(c),expected=[['WIDE','WIDE'],['NO_BALL','NO_BALL'],['WICKET','CAUGHT'],['DOT',0],['SINGLE',1],['TWO',2],['THREE',3],['FOUR',4],['SIX',6]];let sum=0;
 for(const [key,value] of expected){const r=sum+weights[key]/2;sum+=weights[key];const ball=generateFixtureBall(c,()=>r);if(typeof value==='number')assert.equal(ball.batRuns,value);else if(value==='CAUGHT')assert.equal(ball.wicketType,value);else assert.equal(ball.extraType,value);assert.doesNotThrow(()=>applyDelivery(c.score,{runs:0,legalBalls:0},ball))}
 const random=seed();for(let i=0;i<10000;i++){const battingSkill=Math.floor(random()*101),bowlingSkill=Math.floor(random()*101),aggression=Math.floor(random()*101),consistency=Math.floor(random()*101),legalBalls=Math.floor(random()*30),wickets=Math.floor(random()*10);const score={runs:Math.floor(random()*80),wickets,legalBalls,oversLimit:5,target:null};const ball=generateFixtureBall({batter:{battingSkill,aggression,consistency},bowler:{bowlingSkill,bowlingStyle:null},pitch:'SLOW',score},random);assert.doesNotThrow(()=>applyDelivery(score,{runs:0,legalBalls:legalBalls%6},ball))}
});
