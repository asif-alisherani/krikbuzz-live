const script=`local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return {n,redis.call('TTL',KEYS[1])}`;
export function createAskLimiter(redis){return async ip=>{const [count,ttl]=await redis.eval(script,{keys:[`ask:ip:${ip}`],arguments:[]});return {allowed:count<=15,retryAfter:Math.max(1,ttl)}}}
