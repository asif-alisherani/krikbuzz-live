/** Simulated heuristic, not calibrated real-world cricket or a win-probability model.
 * The outcome remains within the existing reducer's simplified rules. */
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const rating=value=>{if(!Number.isInteger(value)||value<0||value>100)throw Error('Invalid player rating');return value};
const PITCHES=new Set(['BALANCED','BATTING_FRIENDLY','PACE_FRIENDLY','SPIN_FRIENDLY','SLOW']);
const ORDER=['WIDE','NO_BALL','WICKET','DOT','SINGLE','TWO','THREE','FOUR','SIX'];

export function fixtureDeliveryWeights({batter,bowler,pitch,score}){
 if(!batter||!bowler||!score||!PITCHES.has(pitch))throw Error('Invalid simulation context');
 const bat=rating(batter.battingSkill),aggression=rating(batter.aggression),consistency=rating(batter.consistency),bowl=rating(bowler.bowlingSkill);
 const {runs,wickets,legalBalls,oversLimit,target=null}=score;
 if(!Number.isSafeInteger(runs)||runs<0||!Number.isInteger(wickets)||wickets<0||wickets>=10||!Number.isInteger(legalBalls)||!Number.isInteger(oversLimit)||oversLimit<1||oversLimit>5||legalBalls<0||legalBalls>=oversLimit*6||target!==null&&(!Number.isInteger(target)||target<1||runs>=target))throw Error('Invalid innings context');
 const remaining=oversLimit*6-legalBalls,skill=(bat-bowl)/100,consistencyEffect=(consistency-50)/50;
 const runRate=legalBalls?runs*6/legalBalls:0;
 const pressure=target!==null?clamp((((target-runs)*6/remaining)-8)/12,-0.6,1):clamp((7.5-runRate)/15,-0.35,0.45);
 const late=clamp((legalBalls/(oversLimit*6)-0.6)*0.7,0,0.28),wicketCaution=clamp((wickets-6)/4,0,1)*0.3;
 const risk=clamp(((aggression-50)/50)*0.4+pressure*0.45+late-wicketCaution,-0.7,0.8);
 const factor=value=>clamp(value,0.55,1.8);
 const w={WIDE:4*factor(1+(60-bowl)/200),NO_BALL:2*factor(1+(60-bowl)/200),WICKET:6*factor(1-0.45*skill+0.38*risk-0.12*consistencyEffect),DOT:30*factor(1-0.35*skill-0.20*risk-0.08*consistencyEffect),SINGLE:26*factor(1+0.15*skill-0.12*risk),TWO:10*factor(1+0.2*skill+0.05*risk),THREE:2*factor(1+0.1*skill),FOUR:15*factor(1+0.70*skill+0.35*risk),SIX:5*factor(1+0.65*skill+0.60*risk)};
 if(pitch==='BATTING_FRIENDLY'){w.FOUR*=1.12;w.SIX*=1.12;w.WICKET*=0.92;w.DOT*=0.95}
 if(pitch==='SLOW'){w.DOT*=1.10;w.SIX*=0.86;w.WICKET*=1.04}
 const style=typeof bowler.bowlingStyle==='string'?bowler.bowlingStyle:'';
 const matchesPitch=pitch==='PACE_FRIENDLY'&&(/FAST|MEDIUM/.test(style))||pitch==='SPIN_FRIENDLY'&&style.includes('SPIN');
 if(matchesPitch){w.WICKET*=1.12;w.DOT*=1.06;w.FOUR*=0.95;w.SIX*=0.95}
 const total=ORDER.reduce((sum,key)=>sum+w[key],0);return Object.fromEntries(ORDER.map(key=>[key,w[key]/total]));
}

export function generateFixtureBall(context,random=Math.random){
 const weights=fixtureDeliveryWeights(context),value=random();if(!Number.isFinite(value)||value<0||value>=1)throw Error('Invalid delivery random source');
 let sum=0,outcome=ORDER.at(-1);for(const key of ORDER){sum+=weights[key];if(value<sum){outcome=key;break}}
 if(outcome==='WIDE')return {batRuns:0,extraRuns:1,extraType:'WIDE',wicketType:null};
 if(outcome==='NO_BALL')return {batRuns:0,extraRuns:1,extraType:'NO_BALL',wicketType:null};
 if(outcome==='WICKET')return {batRuns:0,extraRuns:0,extraType:null,wicketType:'CAUGHT'};
 return {batRuns:{DOT:0,SINGLE:1,TWO:2,THREE:3,FOUR:4,SIX:6}[outcome],extraRuns:0,extraType:null,wicketType:null};
}
