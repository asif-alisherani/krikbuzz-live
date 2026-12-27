import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMMENTARY_LANGUAGE, commentaryOptions, commentaryLeads, commentaryClosings,
  createCommentaryGenerator
} from '../src/ai/commentary.js';
import {createOpenAICompatibleJson} from '../src/ai/provider.js';
import {createGeminiJson} from '../src/ai/gemini.js';
import {createGeminiModerator} from '../src/ai/moderation.js';
import {createAskClassifier} from '../src/ai/ask.js';

const sampleBalls = [
  {legal: true, bat_runs: 4, extra_runs: 0, extra_type: null, wicket_type: null},
  {legal: true, bat_runs: 0, extra_runs: 0, extra_type: null, wicket_type: null},
  {legal: false, bat_runs: 0, extra_runs: 1, extra_type: 'WIDE', wicket_type: null},
  {legal: false, bat_runs: 2, extra_runs: 1, extra_type: 'NO_BALL', wicket_type: null},
  {legal: true, bat_runs: 0, extra_runs: 0, extra_type: null, wicket_type: 'BOWLED'}
];

test('AI commentary language is pinned to English', () => {
  assert.equal(COMMENTARY_LANGUAGE, 'en');
});

test('every selectable commentary phrase is ASCII English (no Hindi/Hinglish can be emitted)', () => {
  const phrases = [
    ...commentaryLeads.filter(p => p !== 'NONE'),
    ...commentaryClosings.filter(p => p !== 'NONE'),
    ...sampleBalls.flatMap(ball => commentaryOptions(ball))
  ];
  assert.ok(phrases.length >= 15);
  for (const phrase of phrases) {
    assert.match(phrase, /^[\x20-\x7E]+$/, `non-English phrase: ${phrase}`);
    assert.doesNotMatch(phrase, /[\u0900-\u097F]/);
  }
});

test('commentary generator instructs English-only and caps output tokens', async () => {
  const ball = sampleBalls[0];
  let captured;
  const generate = createCommentaryGenerator(async args => {
    captured = args;
    return {lead: 'NONE', outcome: commentaryOptions(ball)[0], closing: 'NONE'};
  });
  const text = await generate(ball);
  assert.equal(text, commentaryOptions(ball)[0]);
  assert.match(captured.system, /English only/);
  assert.equal(captured.maxTokens, 64);
});

test('AICredits adapter forwards max_tokens only when requested', async () => {
  const bodies = [];
  const fetchImpl = async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true, status: 200,
      headers: {get: () => null},
      json: async () => ({choices: [{message: {content: '{"a":1}'}}]})
    };
  };
  const generate = createOpenAICompatibleJson({apiKey: 'sk-test', fetchImpl});
  await generate({system: 's', text: 't', schema: {}, maxTokens: 64});
  assert.equal(bodies[0].max_tokens, 64);
  await generate({system: 's', text: 't', schema: {}});
  assert.equal('max_tokens' in bodies[1], false);
});

test('Gemini adapter forwards maxOutputTokens only when requested', async () => {
  const bodies = [];
  const fetchImpl = async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true, status: 200,
      headers: {get: () => null},
      json: async () => ({candidates: [{content: {parts: [{text: '{"a":1}'}]}}]})
    };
  };
  const generate = createGeminiJson({apiKey: 'test-key', model: 'gemini-3.5-flash-lite', fetchImpl});
  await generate({system: 's', text: 't', schema: {}, maxTokens: 32});
  assert.equal(bodies[0].generationConfig.maxOutputTokens, 32);
  await generate({system: 's', text: 't', schema: {}});
  assert.equal('maxOutputTokens' in bodies[1].generationConfig, false);
});

test('moderation and Ask classification cap their tiny JSON outputs', async () => {
  let moderationArgs, askArgs;
  const moderate = createGeminiModerator({generateJson: async args => { moderationArgs = args; return {decision: 'allow'}; }});
  assert.equal(await moderate('well played'), 'allow');
  assert.equal(moderationArgs.maxTokens, 32);
  const classify = createAskClassifier(async args => { askArgs = args; return {intent: 'CURRENT_SCORE'}; });
  assert.equal(await classify('current score?'), 'CURRENT_SCORE');
  assert.equal(askArgs.maxTokens, 32);
});
