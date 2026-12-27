// Self-consistency check on independent legacy-generator outcomes; not cricket calibration.
import {generateBall} from '../server/src/simulator/engine.js';
import {estimateWin} from '../server/src/matches/probability-model.js';
const count=Number(process.env.DIAGNOSTIC_MATCHES||500);if(!Number.isInteger(count)||count<10||count>5000)throw Error('DIAGNOSTIC_MATCHES must be 10–5000');
function rng(seed){let x=seed>>>0||1;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}}
const groups={first:[],chase:[]};
for(let m=0;m<count;m++){
 const random=rng(100003+m),oversLimit=5,checkpoints=[];
 function innings(initial,target,stage){const s={...initial};let draws=0;while(s.legalBalls<30&&s.wickets<10&&(target===null||s.runs<target)){if(s.legalBalls===15&&!checkpoints.some(x=>x.stage===stage))checkpoints.push({stage,state:{inningsNo:stage==='first'?1:2,...s,oversLimit,target,seed:`estimate-${m}-${stage}`}});if(++draws>1000)throw Error('delivery bound');const b=generateBall(random);s.runs+=b.batRuns+b.extraRuns;if(b.wicketType)s.wickets++;if(!b.extraType)s.legalBalls++}return s.runs}
 const first=innings({runs:0,wickets:0,legalBalls:0},null,'first'),second=innings({runs:0,wickets:0,legalBalls:0},first+1,'chase'),outcome=second>first?'second':second===first?'tie':'first';
 for(const cp of checkpoints){const e=estimateWin(cp.state),p=[e.firstPercent/100,e.secondPercent/100,e.tiePercent/100],actual=['first','second','tie'].map(x=>x===outcome?1:0),brier=p.reduce((sum,x,i)=>sum+(x-actual[i])**2,0);groups[cp.stage].push({p:p[1],won:outcome==='second'?1:0,brier})}
}
const result={matches:count,model:'legacy generic',disclaimer:'Synthetic independent outcomes from the same simplified legacy delivery distribution; not real-world calibration or evidence for fictional skill model.',groups:{}};
for(const [stage,rows] of Object.entries(groups)){result.groups[stage]={checkpoints:rows.length,brier:Math.round(rows.reduce((s,r)=>s+r.brier,0)/Math.max(1,rows.length)*10000)/10000,buckets:Array.from({length:5},(_,i)=>{const b=rows.filter(r=>r.p>=i*.2&&(i===4?r.p<=1:r.p<(i+1)*.2));return {range:`${i*20}-${(i+1)*20}%`,count:b.length,meanPredicted:b.length?Math.round(b.reduce((s,r)=>s+r.p,0)/b.length*1000)/10:null,observed:b.length?Math.round(b.reduce((s,r)=>s+r.won,0)/b.length*1000)/10:null}})}}console.log(JSON.stringify(result,null,2));
