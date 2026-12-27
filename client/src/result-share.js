import {localizeRecordedResult} from './recorded-result-i18n.js';
/** Build a public-only result from a completed, persisted scorecard. */
export function completedResult(data,language='en'){
 if(data?.cycle?.status!=='COMPLETED'||!Number.isInteger(data.cycle.number)||!Array.isArray(data.innings)||!data.innings.length)return null;
 const innings=data.innings.map(i=>({name:i.battingTeam?.name||'Team',runs:i.runs,wickets:i.wickets,overs:i.overs}));
 if(innings.some(i=>!Number.isInteger(i.runs)||!Number.isInteger(i.wickets)||typeof i.overs!=='string'))return null;
 const result=typeof data.cycle.resultText==='string'&&data.cycle.resultText?data.cycle.resultText:data.cycle.result==='TIE'?'Match tied':'Result unavailable';
 const displayResult=localizeRecordedResult(result,language);const text=[language==='hi'?`क्रिकबज़ लाइव · सिम्युलेटेड मैच #${data.cycle.number}`:`Krikbuzz Live · Simulated match #${data.cycle.number}`,...innings.map(i=>`${i.name}: ${i.runs}/${i.wickets} (${i.overs} ${language==='hi'?'ओवर':'overs'})`),displayResult].join('\n');
 return {number:data.cycle.number,innings,result:displayResult,text,language};
}
/** Locally generated PNG: no external resources, session or personal data. */
export function drawResultCard(summary){
 const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;const c=canvas.getContext('2d');if(!c)throw Error('Image creation is unavailable.');
 c.fillStyle='#111713';c.fillRect(0,0,1200,630);c.fillStyle='#b6ed53';c.fillRect(72,68,9,55);c.font='bold 28px sans-serif';c.fillText('KRIKBUZZ LIVE',100,106);c.fillStyle='#bdd2a6';c.font='22px sans-serif';c.fillText(summary.language==='hi'?`सिम्युलेटेड मैच #${summary.number}  ·  अंतिम`:`SIMULATED MATCH #${summary.number}  ·  FINAL`,72,179,1056);
 let y=260;for(const i of summary.innings.slice(0,2)){c.fillStyle='#f3f7ee';c.font='bold 38px sans-serif';c.fillText(i.name,72,y,720);c.textAlign='right';c.fillStyle='#c9f977';c.fillText(`${i.runs}/${i.wickets}  (${i.overs})`,1128,y,390);c.textAlign='left';y+=95}
 c.fillStyle='#293826';c.fillRect(72,470,1056,100);c.fillStyle='#f2f7ec';c.font='bold 31px sans-serif';c.fillText(summary.result,100,532,1000);
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image creation is unavailable.')),'image/png'));
}
