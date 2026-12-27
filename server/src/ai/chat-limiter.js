import {randomUUID} from 'node:crypto';
// Uses Redis server time and counts all attempts, including blocked/rate-limited attempts.
const script=`local t=redis.call('TIME'); local now=t[1]*1000+math.floor(t[2]/1000); redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-10000); local count=redis.call('ZCARD',KEYS[1]); redis.call('ZADD',KEYS[1],now,ARGV[1]); redis.call('PEXPIRE',KEYS[1],11000); local oldest=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES'); return {count,math.max(1,math.ceil((tonumber(oldest[2])+10000-now)/1000))}`;
export function createChatLimiter(redis){return async(matchId,userId)=>{const [count,retryAfter]=await redis.eval(script,{keys:[`chat-rate:${matchId}:${userId}`],arguments:[randomUUID()]});return {allowed:count<5,retryAfter}}}
