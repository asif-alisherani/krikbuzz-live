/** Display-only aggregates from API-recorded overs. No prediction or extrapolation. */
export function analyticsSeries(innings){
 return innings.map(i=>{const completed=[];return {...i,overs:i.overs.map(o=>{if(!o.partial)completed.push(o.runs);const sample=o.partial?[]:completed.slice(-3);return {...o,rollingAverage:sample.length?Math.round(sample.reduce((a,b)=>a+b,0)*100/sample.length)/100:null,averageOvers:sample.length}})}});
}
export function comparisonRows(innings){
 const overs=[...new Set(innings.flatMap(i=>i.overs.map(o=>o.over)))].sort((a,b)=>a-b);
 return overs.map(over=>({over,values:innings.map(i=>i.overs.find(o=>o.over===over)||null)}));
}
/** Map only persisted delivery fields to a symbolic event. No direction is inferred. */
export function deliveryPresentation(delivery){
 if(!delivery)return {kind:'waiting',label:'Waiting for a delivery',symbol:'–'};
 if(delivery.wicket)return {kind:'wicket',label:'Wicket',symbol:'W'};
 if(delivery.batRuns===6)return {kind:'boundary',label:'Six',symbol:'6'};
 if(delivery.batRuns===4)return {kind:'boundary',label:'Four',symbol:'4'};
 if(delivery.batRuns===0)return delivery.extras?{kind:'extra',label:'Extras',symbol:'+'}:{kind:'dot',label:'Dot ball',symbol:'0'};
 return {kind:'runs',label:`${delivery.batRuns} bat run${delivery.batRuns===1?'':'s'}`,symbol:String(delivery.batRuns)};
}
