/** Pure, deliberately simplified cricket reducer. Never mutates its inputs. */
const BAT_RUNS = new Set([0, 1, 2, 3, 4, 6]);
const WICKETS = new Set(['BOWLED', 'CAUGHT', 'LBW', 'STUMPED']);
const integer = n => Number.isSafeInteger(n);
export function oversString(legalBalls) {
  if (!integer(legalBalls) || legalBalls < 0) throw new Error('Invalid legal ball count');
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
export function runRate(runs, legalBalls) {
  if (!integer(runs) || runs < 0 || !integer(legalBalls) || legalBalls < 0) throw new Error('Invalid score');
  return legalBalls ? Math.round((runs * 6 / legalBalls) * 100) / 100 : 0;
}
export function bucketForRuns(runs) {
  if (!integer(runs) || runs < 0) throw new Error('Invalid over runs');
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
}
export function predictionPoints(predicted, actual) {
  const buckets = ['0-5', '6-10', '11+'];
  const a = buckets.indexOf(predicted), b = buckets.indexOf(actual);
  if (a === -1 || b === -1) throw new Error('Invalid prediction bucket');
  return [10, 3, 0][Math.abs(a - b)];
}
/**
 * Ball describes {batRuns, extraRuns, extraType, wicketType}.
 * Wides/no-balls are illegal; under this demo's simplified rules wickets
 * occur only on legal dot balls. score & over are pre-delivery state.
 * A partially completed innings closes the prediction over as VOID.
 */
export function applyDelivery(score, over, ball) {
  const {runs,wickets,legalBalls,oversLimit,target=null} = score;
  if (![runs,wickets,legalBalls,oversLimit].every(integer) || runs<0 || wickets<0 || wickets>=10 || legalBalls<0 || oversLimit<1 || legalBalls>=oversLimit*6 || (target!==null && (!integer(target)||target<1||runs>=target))) throw new Error('Invalid or completed innings state');
  if (!integer(over.runs) || over.runs<0 || !integer(over.legalBalls) || over.legalBalls<0 || over.legalBalls>5 || over.legalBalls!==legalBalls%6) throw new Error('Invalid over state');
  const {batRuns,extraRuns,extraType=null,wicketType=null}=ball;
  if (!BAT_RUNS.has(batRuns) || !integer(extraRuns) || extraRuns<0) throw new Error('Invalid runs');
  const legal=extraType===null;
  if (legal && extraRuns!==0) throw new Error('Legal delivery cannot have extras in this demo');
  if (extraType==='WIDE' && (batRuns!==0 || extraRuns<1 || extraRuns>5)) throw new Error('Invalid wide');
  if (extraType==='NO_BALL' && extraRuns!==1) throw new Error('Invalid no-ball');
  if (!legal && extraType!=='WIDE' && extraType!=='NO_BALL') throw new Error('Unsupported extra');
  if (wicketType!==null && (!WICKETS.has(wicketType) || !legal || batRuns!==0 || extraRuns!==0)) throw new Error('Invalid wicket');
  const total=batRuns+extraRuns, nextRuns=runs+total, nextWickets=wickets+(wicketType?1:0), nextLegal=legalBalls+(legal?1:0), overLegal=over.legalBalls+(legal?1:0), overRuns=over.runs+total;
  if (![nextRuns,nextLegal,overRuns].every(integer)) throw new Error('Score overflow');
  const chaseWon=target!==null && nextRuns>=target;
  const inningsComplete=chaseWon || nextWickets===10 || nextLegal===oversLimit*6;
  const overStatus=overLegal===6?'COMPLETE':inningsComplete?'VOID':'STARTED';
  return {
    score:{...score,runs:nextRuns,wickets:nextWickets,legalBalls:nextLegal},
    over:{...over,runs:overRuns,legalBalls:overLegal,status:overStatus,actualBucket:overStatus==='COMPLETE'?bucketForRuns(overRuns):null},
    event:{legal,ballInOver:over.legalBalls+1,batRuns,extraRuns,extraType,wicketType,totalRuns:total},
    inningsComplete,chaseWon
  };
}
/** Resolve second-innings winner from final, already completed scores. */
export function chaseResult(firstRuns, secondRuns, target, chaseComplete) {
  if (![firstRuns,secondRuns,target].every(integer) || firstRuns<0 || secondRuns<0 || target!==firstRuns+1 || typeof chaseComplete!=='boolean') throw new Error('Invalid chase result');
  if (secondRuns>=target) return 'CHASING_TEAM_WINS';
  if (!chaseComplete) return null;
  return secondRuns===firstRuns?'TIE':'FIRST_TEAM_WINS';
}
