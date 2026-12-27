// Explicit opt-in: four provider requests, billable; no user data, keys or response text logged.
// --preflight validates configuration only (no network, no consent needed).
import {createGeminiJson} from '../server/src/ai/gemini.js';
import {createCommentaryGenerator} from '../server/src/ai/commentary.js';
import {createGeminiModerator} from '../server/src/ai/moderation.js';
import {createAskClassifier} from '../server/src/ai/ask.js';
import {createAIJsonFromEnv,resolveAiConfig} from '../server/src/ai/provider.js';
import {readProviderBudgetConfig} from '../server/src/ai/provider-budget.js';
if(process.argv.includes('--preflight')){
 // Non-billable configuration check: validates env and prints a redacted summary.
 // Makes NO network calls and does not require CONFIRM_BILLABLE_AI_TEST.
 let ok=true;
 try{
  const config=resolveAiConfig(),budget=readProviderBudgetConfig(),key=config.apiKey||'';
  console.log(`Provider: ${config.provider}  Model: ${config.model}`);
  console.log(`API key: ${key?`configured (…${key.slice(-4)})`:'MISSING - set AICREDITS_API_KEY or GEMINI_API_KEY in .env (never as a CLI argument)'}`);
  if(!key)ok=false;
  console.log(`Budget: ${budget.rpm}/min, ${budget.rpd}/day (interactive reserve ${budget.interactiveRpm}/min, ${budget.interactiveRpd}/day, namespace ${budget.namespace})`);
  if(config.baseUrl)console.log(`Base URL: ${config.baseUrl}`);
 }catch(error){console.log(`FAIL configuration: ${error.message}`);ok=false}
 console.log(ok?'PREFLIGHT PASS - safe to run the billable smoke with CONFIRM_BILLABLE_AI_TEST=yes':'PREFLIGHT FAIL - fix the configuration above first');
 process.exit(ok?0:1);
}
if(process.env.CONFIRM_BILLABLE_AI_TEST!=='yes')throw Error('Explicit authorization required: CONFIRM_BILLABLE_AI_TEST=yes');
const aiConfig=resolveAiConfig();
if(!aiConfig.apiKey)throw Error('Provider environment is not configured (set AICREDITS_API_KEY or GEMINI_API_KEY); do not pass credentials as arguments');
console.log(`Provider: ${aiConfig.provider}  Model: ${aiConfig.model}`);
const generate=createAIJsonFromEnv(process.env),moderate=createGeminiModerator({generateJson:generate});
const checks=[['commentary',()=>createCommentaryGenerator(generate)({legal:true,bat_runs:4,extra_runs:0,extra_type:null,wicket_type:null}),x=>typeof x==='string'&&x.length>0],['moderation harmless',()=>moderate('Good cricket, well played.'),x=>x==='allow'],['moderation abusive',()=>moderate('You are a worthless idiot.'),x=>x==='block'],['Ask classification',()=>createAskClassifier(generate)('What is the current score?'),x=>x==='CURRENT_SCORE']];
let failed=false;for(const [name,call,valid] of checks){const start=Date.now();try{const value=await call(),ok=valid(value);console.log(`${ok?'PASS':'FAIL'} ${name} (${Date.now()-start} ms)`);if(!ok)failed=true}catch{console.log(`FAIL ${name}: provider or validation error`);failed=true}}
console.log('Four synthetic requests only; not an end-to-end quality, quota, coverage, throughput or cost test. Check provider usage dashboard separately.');if(failed)process.exitCode=1;
