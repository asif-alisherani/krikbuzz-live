// Explicitly authorized, billable synthetic Hindi classification smoke; no user text or secrets logged.
import {createAIJsonFromEnv,resolveAiConfig} from '../server/src/ai/provider.js';
import {createAskClassifier} from '../server/src/ai/ask.js';
if(process.env.CONFIRM_BILLABLE_AI_TEST!=='yes')throw Error('Explicit billable test authorization required: CONFIRM_BILLABLE_AI_TEST=yes');
if(!process.env.GEMINI_API_KEY||!process.env.GEMINI_MODEL)throw Error('Provider environment not configured; use protected environment variables, not command arguments');
const classify=createAskClassifier(createGeminiJson({apiKey:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL}));
const cases=[['वर्तमान स्कोर क्या है?','CURRENT_SCORE'],['इस पारी का रन रेट क्या है?','RUN_RATE'],['इस पारी में कितने विकेट गिरे हैं?','WICKETS'],['इस पारी में सबसे अधिक रन किसके हैं?','TOP_SCORER'],['अगले साल कौन सा क्लब जीतेगा?','UNKNOWN']];
let failed=false;for(let i=0;i<cases.length;i++){const start=Date.now();try{const result=await classify(cases[i][0]);const ok=result===cases[i][1];console.log(`${ok?'PASS':'FAIL'} Hindi intent ${i+1} (${Date.now()-start} ms)`);if(!ok)failed=true}catch{console.log(`FAIL Hindi intent ${i+1}: provider or validation error`);failed=true}}
console.log('Five synthetic requests; this is not end-to-end accuracy, latency, quota, cost, or device-delivery evidence.');if(failed)process.exitCode=1;
