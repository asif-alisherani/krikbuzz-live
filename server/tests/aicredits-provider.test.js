import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOpenAICompatibleJson, createAIJsonFromEnv, resolveAiConfig, AiProviderError
} from '../src/ai/provider.js';
import {readProviderBudgetConfig} from '../src/ai/provider-budget.js';

function mockResponse({status = 200, body = {}, headers = {}, hintText} = {}) {
  const res = {
    ok: status >= 200 && status < 300,
    status,
    headers: {get: name => headers[String(name).toLowerCase()] ?? headers[name] ?? null},
    json: async () => body,
    text: async () => hintText ?? JSON.stringify(body),
    clone() { return res; }
  };
  return res;
}

const okBody = content => ({
  id: 'chatcmpl-test', object: 'chat.completion',
  choices: [{index: 0, message: {role: 'assistant', content}, finish_reason: 'stop'}],
  usage: {prompt_tokens: 10, completion_tokens: 5, total_tokens: 15}
});

function recorder(handler) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({url, options, body: JSON.parse(options.body)});
    return handler(calls.length, url, options);
  };
  return {calls, fetchImpl};
}

test('sends an OpenAI-compatible request and parses JSON content', async () => {
  const {calls, fetchImpl} = recorder(() => mockResponse({body: okBody('{"decision":"allow"}')}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  const value = await generate({system: 'SYS', text: 'hello', schema: {}});
  assert.deepEqual(value, {decision: 'allow'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.aicredits.in/v1/chat/completions');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.authorization, 'Bearer sk-test');
  assert.equal(calls[0].body.model, 'mistralai/mistral-nemo');
  assert.equal(calls[0].body.temperature, 0);
  assert.deepEqual(calls[0].body.response_format, {type: 'json_object'});
  assert.deepEqual(calls[0].body.messages, [
    {role: 'system', content: 'SYS'},
    {role: 'user', content: 'hello'}
  ]);
});

test('parses array content parts and strips markdown fences', async () => {
  const parts = recorder(() => mockResponse({body: okBody([{type: 'text', text: '```json\n{"intent":"RUN_RATE"}\n```'}])}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl: parts.fetchImpl});
  assert.deepEqual(await generate({system: 's', text: 't', schema: {}}), {intent: 'RUN_RATE'});
});

test('rejects non-JSON content', async () => {
  const {fetchImpl} = recorder(() => mockResponse({body: okBody('not json at all')}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  await assert.rejects(() => generate({system: 's', text: 't', schema: {}}), /Invalid AI response/);
});

test('fails closed without an API key and never calls the provider', async () => {
  const {calls, fetchImpl} = recorder(() => mockResponse({body: okBody('{}')}));
  const generate = createOpenAICompatibleJson({apiKey: '', fetchImpl});
  await assert.rejects(() => generate({system: 's', text: 't', schema: {}}), /not configured/);
  assert.equal(calls.length, 0);
});

test('HTTP 429 raises AiProviderError with backoff and cools the shared budget down', async () => {
  const cooled = [];
  const budget = {acquire: async () => {}, coolDown: async ms => cooled.push(ms)};
  const {fetchImpl} = recorder(() => mockResponse({status: 429, body: {error: 'rate limited'}}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl, budget});
  await assert.rejects(
    () => generate({system: 's', text: 't', schema: {}}),
    err => err instanceof AiProviderError && err.status === 429 && err.retryAfterMs === 60000
  );
  assert.deepEqual(cooled, [60000]);
});

test('HTTP 402 (credits exhausted) defers for at least an hour', async () => {
  const {fetchImpl} = recorder(() => mockResponse({status: 402, body: {error: 'insufficient credits'}}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  await assert.rejects(
    () => generate({system: 's', text: 't', schema: {}}),
    err => err instanceof AiProviderError && err.status === 402 && err.retryAfterMs >= 3600000
  );
});

test('retries once without response_format only when the provider rejects that field', async () => {
  const {calls, fetchImpl} = recorder(n => n === 1
    ? mockResponse({status: 400, body: {}, hintText: '{"error":"response_format is not supported for this model"}'})
    : mockResponse({body: okBody('{"style":"SCORES_FIRST"}')}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  assert.deepEqual(await generate({system: 's', text: 't', schema: {}}), {style: 'SCORES_FIRST'});
  assert.equal(calls.length, 2);
  assert.equal('response_format' in calls[1].body, false);
});

test('other HTTP 400 responses are not retried', async () => {
  const {calls, fetchImpl} = recorder(() => mockResponse({status: 400, body: {}, hintText: '{"error":"model not found"}'}));
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  await assert.rejects(() => generate({system: 's', text: 't', schema: {}}), err => err.status === 400);
  assert.equal(calls.length, 1);
});

test('invalid model identifiers are rejected at construction', () => {
  assert.throws(() => createOpenAICompatibleJson({apiKey: 'sk-x', model: 'bad model'}), /Invalid AI model/);
  assert.throws(() => createOpenAICompatibleJson({apiKey: 'sk-x', model: '../etc'}), /Invalid AI model/);
});

test('budget acquisition uses the caller category', async () => {
  const seen = [];
  const budget = {acquire: async category => seen.push(category), coolDown: async () => {}};
  const {fetchImpl} = recorder(() => mockResponse({body: okBody('{"a":1}')}));
  await createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl, budget, category: 'background'})({system: 's', text: 't', schema: {}});
  assert.deepEqual(seen, ['background']);
});

test('resolveAiConfig selects AICredits from its key alone', () => {
  const config = resolveAiConfig({AICREDITS_API_KEY: 'sk-live-x'});
  assert.equal(config.provider, 'aicredits');
  assert.equal(config.model, 'mistralai/mistral-nemo');
  assert.equal(config.baseUrl, 'https://api.aicredits.in/v1');
  assert.equal(config.apiKey, 'sk-live-x');
});

test('resolveAiConfig defaults to Gemini and honours explicit AI_PROVIDER', () => {
  assert.equal(resolveAiConfig({}).provider, 'gemini');
  assert.equal(resolveAiConfig({}).model, 'gemini-3.5-flash-lite');
  assert.equal(resolveAiConfig({GEMINI_API_KEY: 'g', AICREDITS_API_KEY: 'sk-x'}).provider, 'gemini');
  assert.equal(resolveAiConfig({AI_PROVIDER: 'aicredits', GEMINI_API_KEY: 'g', AICREDITS_API_KEY: 'sk-x'}).provider, 'aicredits');
  assert.equal(resolveAiConfig({AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'g', AICREDITS_API_KEY: 'sk-x'}).provider, 'gemini');
  assert.equal(resolveAiConfig({AICREDITS_API_KEY: 'sk-x', AI_MODEL: 'mistralai/mistral-medium'}).model, 'mistralai/mistral-medium');
  assert.throws(() => resolveAiConfig({AI_PROVIDER: 'bogus'}), /Unsupported AI_PROVIDER/);
});

test('resolveAiConfig normalizes a trailing /chat/completions base URL', () => {
  const config = resolveAiConfig({AICREDITS_API_KEY: 'sk-x', AICREDITS_BASE_URL: 'https://api.aicredits.in/v1/chat/completions/'});
  assert.equal(config.baseUrl, 'https://api.aicredits.in/v1');
});

test('createAIJsonFromEnv builds a working AICredits generator', async () => {
  const {calls, fetchImpl} = recorder(() => mockResponse({body: okBody('{"decision":"block"}')}));
  const generate = createAIJsonFromEnv({AICREDITS_API_KEY: 'sk-env'}, {fetchImpl, category: 'interactive'});
  assert.deepEqual(await generate({system: 's', text: 't', schema: {}}), {decision: 'block'});
  assert.equal(calls[0].body.model, 'mistralai/mistral-nemo');
});

test('provider budget defaults differ per provider; explicit env always wins', () => {
  assert.deepEqual(
    (() => { const c = readProviderBudgetConfig({}); return [c.rpm, c.rpd, c.interactiveRpm, c.interactiveRpd]; })(),
    [15, 500, 3, 100]
  );
  assert.deepEqual(
    (() => { const c = readProviderBudgetConfig({AI_PROVIDER: 'aicredits'}); return [c.rpm, c.rpd, c.interactiveRpm, c.interactiveRpd]; })(),
    [30, 16000, 5, 1000]
  );
  assert.equal(readProviderBudgetConfig({AICREDITS_API_KEY: 'sk-x'}).rpm, 30);
  assert.equal(readProviderBudgetConfig({AI_PROVIDER: 'aicredits', AI_PROVIDER_RPM: '45'}).rpm, 45);
  assert.equal(readProviderBudgetConfig({AI_PROVIDER_RPM: '45'}).rpm, 45);
});

test('JSON-mode fallback reserves a second request before calling provider', async () => {
  const {calls,fetchImpl}=recorder(n=>n===1
    ? mockResponse({status:400,body:{},hintText:'response_format unsupported'})
    : mockResponse({body:okBody('{"ok":true}')}));
  let reservations=0;
  const generate=createOpenAICompatibleJson({apiKey:'sk-test',fetchImpl,budget:{acquire:async()=>{reservations++},coolDown:async()=>{}}});
  assert.deepEqual(await generate({system:'s',text:'t',schema:{}}),{ok:true});
  assert.equal(reservations,2);
  assert.equal(calls.length,2);
});


test('explicit schema reaches AICredits and survives fallback without repeated unsupported requests', async () => {
  const schema={type:'OBJECT',properties:{intent:{type:'STRING',enum:['TOP_SCORER','UNKNOWN']}},required:['intent']};
  const {calls,fetchImpl}=recorder(n=>n===1 ? mockResponse({status:400,hintText:'response_format unsupported'}) : mockResponse({body:okBody('{"intent":"TOP_SCORER"}')}));
  const generate=createOpenAICompatibleJson({apiKey:'sk-test',fetchImpl});
  for(let i=0;i<2;i++)assert.deepEqual(await generate({system:'Classify only',text:'who is top scorer?',schema}),{intent:'TOP_SCORER'});
  assert.equal(calls.length,3);
  for(const {body} of calls)assert.ok(body.messages[0].content.includes(JSON.stringify(schema)));
  assert.equal('response_format' in calls[1].body,false);
  assert.equal('response_format' in calls[2].body,false);
});
