// Independent, deterministic visual simulation. It does not consume scoring RNG.
function hash(text){let x=2166136261;for(const c of text){x^=c.charCodeAt(0);x=Math.imul(x,16777619)}return x>>>0}
const round=n=>Math.round(n*10000)/10000;
/** Normalized field coordinates. Ambient movement is synthetic, not fielding skill or action. */
export function simulateBallVisual({matchId,seq,batRuns,fielders}){
 if(typeof matchId!=='string'||typeof seq!=='bigint'||!Number.isInteger(batRuns)||batRuns<0||!Array.isArray(fielders)||fielders.length!==11||new Set(fielders).size!==11)throw Error('Invalid visual input');
 const key=hash(`${matchId}:${seq}`),angle=key/4294967296*Math.PI*2,radius=batRuns===0?0:batRuns>=6?.94:batRuns>=4?.8:Math.min(.7,.23+batRuns*.12),shot=radius?{x:round(Math.cos(angle)*radius),y:round(Math.sin(angle)*radius)}:null;
 const t=Number(seq%100000n),players=fielders.map((id,i)=>{const a=i*2*Math.PI/11,base=.60,phase=hash(`${matchId}:${id}`)/4294967296*Math.PI*2;const pos=n=>({x:round(base*Math.cos(a)+.05*Math.cos(phase+n*.12)),y:round(base*Math.sin(a)+.05*Math.sin(phase+n*.12))});return {playerId:id,from:pos(t-1),to:pos(t)}});
 return {shot,fielders:players};
}
