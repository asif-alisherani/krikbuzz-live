/** Exact outcome reconstructed solely from committed delivery facts. */
export function factualCommentary(ball){
 const runs=ball.bat_runs,extras=ball.extra_runs,total=runs+extras;
 if(ball.wicket_type)return 'Wicket.';
 if(ball.extra_type==='WIDE')return `Wide, ${extras} extra run${extras===1?'':'s'}.`;
 if(ball.extra_type==='NO_BALL')return `No-ball, ${total} total run${total===1?'':'s'}.`;
 if(runs===0)return 'Dot ball.';
 return `${runs} run${runs===1?'':'s'}.`;
}
