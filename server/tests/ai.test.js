import {test} from 'node:test';import assert from 'node:assert/strict';import {createAskClassifier} from '../src/ai/ask.js';import {commentaryOptions,createCommentaryGenerator} from '../src/ai/commentary.js';import {createGeminiJson} from '../src/ai/gemini.js';
test('AI intent classifier only accepts allowlisted intent and no extra fields',async()=>{assert.equal(await createAskClassifier(async()=>({intent:'TOP_SCORER'}))('who?'),'TOP_SCORER');for(const output of [{intent:'BOGUS'},{intent:'CURRENT_SCORE',answer:'100'},null])await assert.rejects(createAskClassifier(async()=>output)('x'))});
test('commentary output must equal a ball-fact-derived option',async()=>{const ball={legal:true,bat_runs:4,extra_runs:0,extra_type:null,wicket_type:null};const options=commentaryOptions(ball);const valid={lead:'Here is the delivery: ',outcome:options[0],closing:' That is the result.'};assert.equal(await createCommentaryGenerator(async()=>valid)(ball),valid.lead+valid.outcome+valid.closing);await assert.rejects(createCommentaryGenerator(async()=>({...valid,outcome:'A century for the batter!'}))(ball));await assert.rejects(createCommentaryGenerator(async()=>({...valid,lead:'A record! '}))(ball));await assert.rejects(createCommentaryGenerator(async()=>({...valid,extra:'fake'}))(ball))});
test('structured provider rejects missing key and malformed provider data',async()=>{await assert.rejects(createGeminiJson()({}));await assert.rejects(createGeminiJson({apiKey:'x',fetchImpl:async()=>({ok:true,json:async()=>({candidates:[]})})})({system:'x',text:'x',schema:{}}));assert.throws(()=>createGeminiJson({apiKey:'x',model:'../../bad'}))});

test('commentary composition accepts only delivery facts and rejects contradictory or extra fields',async()=>{
 const examples=[
  {ball:{legal:true,bat_runs:0,extra_runs:0,extra_type:null,wicket_type:null},contains:/dot ball/i},
  {ball:{legal:true,bat_runs:6,extra_runs:0,extra_type:null,wicket_type:null},contains:/6 runs/},
  {ball:{legal:false,bat_runs:0,extra_runs:2,extra_type:'WIDE',wicket_type:null},contains:/2 extra runs/},
  {ball:{legal:false,bat_runs:4,extra_runs:1,extra_type:'NO_BALL',wicket_type:null},contains:/1 extra run and 4 off the bat/},
  {ball:{legal:true,bat_runs:0,extra_runs:0,extra_type:null,wicket_type:'CAUGHT'},contains:/wicket/i}
 ];
 for(const {ball,contains} of examples){
  let captured;const generate=createCommentaryGenerator(async input=>{captured=JSON.parse(input.text);return {lead:'NONE',outcome:commentaryOptions(ball)[0],closing:'NONE'}});
  assert.match(await generate({...ball,privateExtra:'must not be sent'}),contains);
  assert.deepEqual(Object.keys(captured.ball).sort(),['batRuns','extraRuns','extraType','legal','wicketType'].sort());
  assert.equal(JSON.stringify(captured).includes('must not be sent'),false);
  await assert.rejects(createCommentaryGenerator(async()=>({lead:'NONE',outcome:'A six and a wicket!',closing:'NONE'}))(ball));
  await assert.rejects(createCommentaryGenerator(async()=>({lead:'NONE',outcome:commentaryOptions(ball)[0],closing:'NONE',other:'fake'}))(ball));
 }
});

test('provider request timeout aborts stalled calls instead of waiting forever',async()=>{
 let aborted=false;const generate=createGeminiJson({apiKey:'test',timeoutMs:10,fetchImpl:async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'))},{once:true}))});
 await assert.rejects(generate({system:'x',text:'x',schema:{}}),/aborted/);assert.equal(aborted,true);
});

import {createProviderBudget,readProviderBudgetConfig,ProviderBudgetError} from '../src/ai/provider-budget.js';
test('provider budget defaults are bounded and rejects invalid values',()=>{
 assert.deepEqual(readProviderBudgetConfig({}),{rpm:15,rpd:500,interactiveRpm:3,interactiveRpd:100,namespace:'default'});
 for(const env of [{AI_PROVIDER_RPM:'0'},{AI_PROVIDER_RPD:'NaN'},{AI_INTERACTIVE_RESERVED_RPM:'15'},{AI_PROVIDER_BUDGET_NAMESPACE:'bad namespace'}])assert.throws(()=>readProviderBudgetConfig(env));
});
test('provider budget shares namespace, fails closed and passes priority and configured limits',async()=>{
 let args;const redis={isReady:true,eval:async(script,options)=>{args=options;return [0,2500]}};
 const budget=createProviderBudget(redis,readProviderBudgetConfig({}));
 await assert.rejects(budget.acquire('background'),e=>e instanceof ProviderBudgetError&&e.retryAfterMs===2500);
 assert.deepEqual(args.arguments.slice(0,5),['15','500','background','3','100']);
 assert.match(args.keys[0],/krikbuzz:ai-budget/);
 redis.eval=async()=>[1,0];await budget.acquire('interactive');
 redis.isReady=false;await assert.rejects(budget.acquire('interactive'),e=>e.code==='AI_BUDGET_UNAVAILABLE');
});
test('Gemini budget denial prevents network calls; status and Retry-After are sanitized',async()=>{
 let fetches=0,cooldown=0;const budget={acquire:async()=>{throw new ProviderBudgetError(5000)},coolDown:async ms=>{cooldown=ms}};
 const generate=createGeminiJson({apiKey:'secret-test-key',budget,fetchImpl:async()=>{fetches++;return {ok:false,status:429,headers:new Headers({'Retry-After':'90'})}}});
 await assert.rejects(generate({system:'x',text:'x',schema:{}}),ProviderBudgetError);assert.equal(fetches,0);
 budget.acquire=async()=>{};await assert.rejects(generate({system:'x',text:'x',schema:{}}),e=>e.status===429&&e.retryAfterMs===90000&&!e.message.includes('secret-test-key'));
 assert.equal(fetches,1);assert.equal(cooldown,90000);
});

test('compact Ask choices map only to grounded lookups',async()=>{
 const labels=['UNKNOWN','TOP_SCORER','CURRENT_SCORE','RUN_RATE','WICKETS'];
 for(let i=0;i<labels.length;i++){for(const choice of [i,String(i)]){let captured;const classify=createAskClassifier(async input=>{captured=input;return {intent:choice}});assert.equal(await classify('Who is the top scorer?'),labels[i]);assert.deepEqual(captured.schema.properties.intent.enum,['0','1','2','3','4']);assert.deepEqual(JSON.parse(captured.text),{question:'Who is the top scorer?'});}}
 for(const output of [{intent:5},{intent:'01'},{intent:true},{intent:1,answer:'100'},[],{},null])await assert.rejects(createAskClassifier(async()=>output)('x'),/Invalid AI intent/);
});
