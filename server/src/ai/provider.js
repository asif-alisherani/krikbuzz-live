import {createGeminiJson, DEFAULT_GEMINI_MODEL} from './gemini.js';

/**
 * AI provider factory. Every AI feature (commentary, moderation, Ask
 * classification, match summaries) consumes one narrow interface:
 *   generateJson({ system, text, schema }) -> parsed JSON object
 * and validates the returned object itself. Providers therefore only differ
 * in transport: a server-side schema validator never trusts provider output.
 *
 * Supported transports:
 *  - `aicredits`: OpenAI-compatible Chat Completions at
 *    https://api.aicredits.in/v1/chat/completions (Bearer `sk-` inference key),
 *    default model `mistralai/mistral-nemo`.
 *  - `gemini`: the native Gemini transport in ./gemini.js (kept for compatibility).
 *
 * Selection (resolveAiConfig): explicit AI_PROVIDER wins; otherwise an
 * AICREDITS_API_KEY selects AICredits, else Gemini. Secrets are read from the
 * environment only and are never logged.
 */
export const AICREDITS_BASE_URL = 'https://api.aicredits.in/v1';
export const DEFAULT_AICREDITS_MODEL = 'mistralai/mistral-nemo';

export class AiProviderError extends Error {
  constructor(status, retryAfterMs) {
    super('AI provider HTTP ' + (Number.isInteger(status) ? status : 'unknown'));
    this.name = 'AiProviderError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

// Log only controlled diagnostic categories. Never log provider bodies, prompts,
// fan messages, API keys, URLs or arbitrary error strings.
const logTimes = new Map();
export function logAiFailure(stage, error) {
  const known = ['AI_BUDGET_UNAVAILABLE','AI_QUOTA_DEFERRED','AI_POLICY_UNAVAILABLE'];
  const outputErrors = ['Invalid AI response','Invalid AI intent','Invalid moderation response','Unverified commentary','Unverified commentary batch','Unverified commentary batch item','AI provider is not configured'];
  const reason = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? 'HTTP_'+error.status
    : known.includes(error?.code) ? error.code
    : ['AbortError','TimeoutError'].includes(error?.name) ? 'TIMEOUT'
    : outputErrors.includes(error?.message) ? error.message : 'UNCLASSIFIED_FAILURE';
  const key = stage+':'+reason, now=Date.now();
  if (now-(logTimes.get(key)||0)<30000) return;
  logTimes.set(key,now);
  console.warn('[ai-diagnostic]',stage,reason);
}

function retryDelay(response) {
  const raw = response.headers?.get?.('Retry-After');
  let ms = 0;
  if (raw) {
    const n = Number(raw);
    ms = Number.isFinite(n) ? n * 1000 : Date.parse(raw) - Date.now();
  }
  const fallback = response.status === 402 ? 3600000
    : response.status === 429 ? 60000
    : response.status === 503 ? 15000
    : [401, 403, 404].includes(response.status) ? 300000 : 0;
  return Math.max(fallback, Math.min(86400000, Number.isFinite(ms) ? Math.max(0, ms) : 0));
}

function validModelId(model) {
  return typeof model === 'string' && model.length >= 1 && model.length <= 200
    && /^[A-Za-z0-9][A-Za-z0-9._\-/:]*$/.test(model) && !model.includes('..');
}

function normalizeBaseUrl(baseUrl) {
  if (typeof baseUrl !== 'string' || !/^https?:\/\/\S+$/.test(baseUrl)) throw Error('Invalid AI base URL');
  let base = baseUrl.trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) base = base.slice(0, -'/chat/completions'.length);
  return base;
}

function extractContent(value) {
  const content = value?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(part => (typeof part?.text === 'string' ? part.text : '')).join('');
  }
  return '';
}

function parseJsonContent(text) {
  let cleaned = (text || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  return JSON.parse(cleaned);
}

async function responseHint(response) {
  try {
    const body = typeof response.clone === 'function'
      ? await response.clone().text()
      : (typeof response.text === 'function' ? await response.text() : '');
    return typeof body === 'string' ? body.slice(0, 2000) : '';
  } catch {
    return '';
  }
}

/**
 * OpenAI-compatible JSON generator (AICredits dialect). Requests JSON mode;
 * only if the provider explicitly rejects `response_format` (HTTP 400 naming
 * it) does it retry once in plain mode — the caller's schema validation of
 * the parsed object is unchanged either way.
 */
export function createOpenAICompatibleJson({
  apiKey,
  baseUrl = AICREDITS_BASE_URL,
  model = DEFAULT_AICREDITS_MODEL,
  timeoutMs = 15000,
  fetchImpl = fetch,
  budget,
  category = 'interactive'
} = {}) {
  if (!validModelId(model)) throw Error('Invalid AI model identifier');
  const base = normalizeBaseUrl(baseUrl);
  let jsonModeSupported = true;
  return async ({system, text, schema, maxTokens}) => {
    // OpenAI-compatible JSON mode enforces JSON syntax, not the requested keys.
    // Carry the caller's exact schema in trusted instructions even in plain-mode fallback.
    const systemPrompt = schema?.properties ? `${system}\nReturn only a JSON object matching this output schema, with no extra keys or prose: ${JSON.stringify(schema)}` : system;
    if (!apiKey) throw Error('AI provider is not configured');
    const send = async (withJsonMode) => {
      if (budget) await budget.acquire(category);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${base}/chat/completions`, {
          method: 'POST',
          headers: {authorization: `Bearer ${apiKey}`, 'content-type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            model,
            messages: [
              {role: 'system', content: systemPrompt},
              {role: 'user', content: text}
            ],
            temperature: 0,
            ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? {max_tokens: maxTokens} : {}),
            ...(withJsonMode ? {response_format: {type: 'json_object'}} : {})
          })
        });
        if (!response.ok) return {ok:false,status:response.status,headers:response.headers,hint:response.status===400?await responseHint(response):''};
        return {ok:true,value:await response.json()};
      } finally {
        clearTimeout(timer);
      }
    };

    let res = await send(jsonModeSupported);
    if (jsonModeSupported && !res.ok && res.status === 400) {
      const hint = res.hint;
      if (/response_format|json_object/i.test(hint)) { jsonModeSupported = false; res = await send(false); }
    }
    if (!res.ok) {
      const delay = retryDelay(res);
      if (delay && budget) await budget.coolDown(delay);
      throw new AiProviderError(res.status, delay);
    }
    const value = res.value;
    try {
      return parseJsonContent(extractContent(value));
    } catch {
      throw Error('Invalid AI response');
    }
  };
}

/**
 * Resolve provider configuration from the environment.
 * Returns { provider, apiKey, model, baseUrl } — apiKey/model/baseUrl may be
 * undefined when nothing is configured; callers fail closed with a clear error.
 */
export function resolveAiConfig(env = process.env) {
  const requested = (env.AI_PROVIDER || '').trim().toLowerCase();
  const aicreditsKey = env.AICREDITS_API_KEY || env.AI_API_KEY || '';
  const geminiKey = env.GEMINI_API_KEY || '';

  let provider;
  if (requested === 'aicredits' || requested === 'openai-compatible' || requested === 'mistral') provider = 'aicredits';
  else if (requested === 'gemini') provider = 'gemini';
  else if (requested === '') provider = (aicreditsKey && !geminiKey) ? 'aicredits' : 'gemini';
  else throw Error('Unsupported AI_PROVIDER: ' + requested);

  if (provider === 'aicredits') {
    return {
      provider,
      apiKey: aicreditsKey || undefined,
      model: env.AI_MODEL || env.AICREDITS_MODEL || DEFAULT_AICREDITS_MODEL,
      baseUrl: normalizeBaseUrl(env.AICREDITS_BASE_URL || env.AI_BASE_URL || AICREDITS_BASE_URL)
    };
  }
  return {
    provider,
    apiKey: geminiKey || undefined,
    model: env.GEMINI_MODEL || env.AI_MODEL || DEFAULT_GEMINI_MODEL,
    baseUrl: undefined
  };
}

/** Create the shared generateJson function for the configured provider. */
export function createAIJsonFromEnv(env = process.env, {budget, category = 'interactive', timeoutMs, fetchImpl} = {}) {
  const config = resolveAiConfig(env);
  if (config.provider === 'aicredits') {
    return createOpenAICompatibleJson({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      ...(timeoutMs ? {timeoutMs} : {}),
      ...(fetchImpl ? {fetchImpl} : {}),
      budget,
      category
    });
  }
  return createGeminiJson({
    apiKey: config.apiKey,
    model: config.model,
    ...(timeoutMs ? {timeoutMs} : {}),
    ...(fetchImpl ? {fetchImpl} : {}),
    budget,
    category
  });
}

export function aiConfigured(env = process.env) {
  return Boolean(resolveAiConfig(env).apiKey);
}
