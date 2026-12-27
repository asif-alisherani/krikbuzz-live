import {randomUUID} from 'node:crypto';

// One rolling 24-hour sorted set counts every attempted external request, including failures.
// Redis TIME is authoritative across all API and worker replicas. Background jobs cannot consume
// the reserved interactive capacity. All processes sharing a provider project MUST share Redis
// and this namespace; different projects should use distinct namespaces.
const RESERVE = `
local t=redis.call('TIME')
local now=t[1]*1000+math.floor(t[2]/1000)
local cool=redis.call('PTTL',KEYS[2])
if cool>0 then return {0,cool} end
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-86400000)
local minute=redis.call('ZCOUNT',KEYS[1],'('..(now-60000),'+inf')
local day=redis.call('ZCARD',KEYS[1])
local mr=tonumber(ARGV[1]); local dr=tonumber(ARGV[2])
if ARGV[3]=='background' then mr=mr-tonumber(ARGV[4]); dr=dr-tonumber(ARGV[5]) end
local wait=0
if minute>=mr then
 local first=redis.call('ZRANGEBYSCORE',KEYS[1],'('..(now-60000),'+inf','WITHSCORES','LIMIT',0,1)
 wait=math.max(wait,60000-now+tonumber(first[2]))
end
if day>=dr then
 local first=redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')
 wait=math.max(wait,86400000-now+tonumber(first[2]))
end
if wait>0 then return {0,wait} end
redis.call('ZADD',KEYS[1],now,ARGV[6])
redis.call('PEXPIRE',KEYS[1],86401000)
return {1,0}
`;
const COOLDOWN=`local n=tonumber(ARGV[1]); if redis.call('PTTL',KEYS[1])<n then redis.call('SET',KEYS[1],'1','PX',n) end; return 1`;
export class ProviderBudgetError extends Error {
 constructor(retryAfterMs,code='AI_QUOTA_DEFERRED'){super(code);this.name='ProviderBudgetError';this.code=code;this.retryAfterMs=retryAfterMs;}
}
function integer(value,defaultValue,min,max,name){
 const n=value==null||value===''?defaultValue:Number(value);
 if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid '+name);
 return n;
}
export function readProviderBudgetConfig(env=process.env){
 // Provider-aware defaults: the Gemini free tier is tiny (15/min, 500/day);
 // a paid OpenAI-compatible key (AICredits) is bounded by wallet credits and
 // the key's own RPM instead. Explicit env values always win.
 const requested=(env.AI_PROVIDER||'').trim().toLowerCase();
 const aicredits=requested==='aicredits'||requested==='openai-compatible'||requested==='mistral'
  ||(requested===''&&!!(env.AICREDITS_API_KEY||env.AI_API_KEY)&&!env.GEMINI_API_KEY);
 const defaults=aicredits?{rpm:120,rpd:300000,reserveRpm:20,reserveRpd:10000}:{rpm:15,rpd:500,reserveRpm:3,reserveRpd:100};
 const rpm=integer(env.AI_PROVIDER_RPM,defaults.rpm,1,100000,'AI_PROVIDER_RPM');
 const rpd=integer(env.AI_PROVIDER_RPD,defaults.rpd,1,10000000,'AI_PROVIDER_RPD');
 const interactiveRpm=integer(env.AI_INTERACTIVE_RESERVED_RPM,Math.min(defaults.reserveRpm,rpm-1),0,rpm-1,'AI_INTERACTIVE_RESERVED_RPM');
 const interactiveRpd=integer(env.AI_INTERACTIVE_RESERVED_RPD,Math.min(defaults.reserveRpd,rpd-1),0,rpd-1,'AI_INTERACTIVE_RESERVED_RPD');
 const namespace=env.AI_PROVIDER_BUDGET_NAMESPACE||'default';
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(namespace))throw Error('Invalid AI_PROVIDER_BUDGET_NAMESPACE');
 return {rpm,rpd,interactiveRpm,interactiveRpd,namespace};
}
export function createProviderBudget(redis,config=readProviderBudgetConfig()){
 const {rpm,rpd,interactiveRpm,interactiveRpd,namespace}=readProviderBudgetConfig({
  AI_PROVIDER_RPM:config.rpm,AI_PROVIDER_RPD:config.rpd,
  AI_INTERACTIVE_RESERVED_RPM:config.interactiveRpm,AI_INTERACTIVE_RESERVED_RPD:config.interactiveRpd,
  AI_PROVIDER_BUDGET_NAMESPACE:config.namespace
 });
 const base='krikbuzz:ai-budget:{'+namespace+'}',keys=[base+':requests',base+':cooldown'];
 return {
  async acquire(category){
   if(!['background','interactive'].includes(category))throw Error('Invalid AI request category');
   if(!redis?.isReady)throw new ProviderBudgetError(5000,'AI_BUDGET_UNAVAILABLE');
   let result;
   try{result=await redis.eval(RESERVE,{keys,arguments:[String(rpm),String(rpd),category,String(interactiveRpm),String(interactiveRpd),randomUUID()]});}
   catch{throw new ProviderBudgetError(5000,'AI_BUDGET_UNAVAILABLE');}
   if(!Array.isArray(result)||![0,1].includes(Number(result[0])))throw new ProviderBudgetError(5000,'AI_BUDGET_UNAVAILABLE');
   if(Number(result[0])!==1)throw new ProviderBudgetError(Math.max(1000,Math.min(86400000,Number(result[1])||5000)));
  },
  async coolDown(ms){
   if(!redis?.isReady)return;
   try{await redis.eval(COOLDOWN,{keys:[keys[1]],arguments:[String(Math.max(1000,Math.min(86400000,Math.ceil(ms))))]});}catch{/* local retry still applies */}
  }
 };
}
