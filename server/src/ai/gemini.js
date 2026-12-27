/** Structured Gemini JSON request; never place secrets or raw provider responses in logs. */
export const DEFAULT_GEMINI_MODEL='gemini-3.5-flash-lite';
export class GeminiProviderError extends Error {
 constructor(status,retryAfterMs){super('Gemini HTTP '+(Number.isInteger(status)?status:'unknown'));this.name='GeminiProviderError';this.status=status;this.retryAfterMs=retryAfterMs;}
}
function retryDelay(response){
 const raw=response.headers?.get?.('Retry-After');
 let ms=0;if(raw){const n=Number(raw);ms=Number.isFinite(n)?n*1000:Date.parse(raw)-Date.now();}
 const fallback=response.status===429?60000:response.status===503?15000:[401,403,404].includes(response.status)?300000:0;
 return Math.max(fallback,Math.min(86400000,Number.isFinite(ms)?Math.max(0,ms):0));
}
export function createGeminiJson({apiKey,model=DEFAULT_GEMINI_MODEL,timeoutMs=8000,fetchImpl=fetch,budget,category='interactive'}={}){
 if(!/^[A-Za-z0-9._-]{1,100}$/.test(model))throw Error('Invalid Gemini model identifier');
  return async({system,text,schema,maxTokens})=>{
  if(!apiKey)throw Error('AI provider is not configured');
  if(budget)await budget.acquire(category);
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),timeoutMs);
  try{
   const res=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},signal:c.signal,body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text}]}],generationConfig:{temperature:0,responseMimeType:'application/json',responseSchema:schema,...(Number.isSafeInteger(maxTokens)&&maxTokens>0?{maxOutputTokens:maxTokens}:{})}})});
   if(!res.ok){const delay=retryDelay(res);if(delay&&budget)await budget.coolDown(delay);throw new GeminiProviderError(res.status,delay);}
   const body=await res.json(),value=body?.candidates?.[0]?.content?.parts?.map(x=>x.text||'').join('');
   try{return JSON.parse(value)}catch{throw Error('Invalid AI response')}
  }finally{clearTimeout(timer)}
 };
}
