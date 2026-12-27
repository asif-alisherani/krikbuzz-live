import {resolveAiConfig,createAIJsonFromEnv} from './provider.js';
import {createProviderBudget} from './provider-budget.js';
/** Policies affect only explicitly configured development workers/APIs; production ignores stored dev values. */
export async function aiServiceEnabled(db,key,mode){
 if(mode!=='development')return true;
 const row=await db.servicePolicy.findUnique({where:{service_key:key},select:{desired_enabled:true}});
 if(!row)throw Error('AI service policy unavailable');return row.desired_enabled!==false;
}
/** Hold a shared policy lock through a short finalization transaction; never across provider calls. */
export async function lockAiServiceEnabled(tx,key,mode){
 if(mode!=='development')return true;
 try{const rows=await tx.$queryRaw`SELECT desired_enabled FROM service_policies WHERE service_key=${key} FOR SHARE`;if(rows.length!==1)throw Error();return rows[0].desired_enabled!==false}catch{const e=Error('AI service policy unavailable');e.code='AI_POLICY_UNAVAILABLE';throw e}
}

/**
 * Live provider probe for the admin panel: one tiny JSON call through the
 * same configured provider the workers use. Results are cached for 30s so
 * panel refreshes cannot burn provider budget. Never throws.
 */
let probeCache = {at: 0, result: null}, probeInFlight;
async function runProbe({budget} = {}) {
  const now = Date.now();

  let config;
  try { config = resolveAiConfig(process.env); } catch { config = {provider: 'unknown', model: null, apiKey: undefined}; }
  let result;
  if (!config.apiKey) {
    result = {status: 'not_configured', provider: config.provider, model: config.model, checkedAt: new Date().toISOString()};
  } else {
    const started = Date.now();
    try {
      if (!budget) throw Error('Shared provider budget unavailable');
      const generateJson = createAIJsonFromEnv(process.env, {budget,category: 'interactive',timeoutMs:10000});
      const value = await generateJson({system: 'Reply with JSON only.', text: 'Reply with {"ok":true}.', temperature: 0, maxTokens: 16});
      const ok = Boolean(value && typeof value === 'object' && value.ok === true);
      result = {status: ok ? 'ok' : 'degraded', provider: config.provider, model: config.model, latencyMs: Date.now() - started, checkedAt: new Date().toISOString(), ...(ok ? {} : {error: 'unexpected_probe_response'})};
    } catch (error) {
      result = {status: 'degraded', provider: config.provider, model: config.model, latencyMs: Date.now() - started, checkedAt: new Date().toISOString(), error: error?.code || error?.name || 'probe_failed'};
    }
  }
  probeCache = {at: now, result};
  return result;
}

export async function probeAiProvider({budget} = {}) {
  if (probeCache.result && Date.now()-probeCache.at < 30000) return probeCache.result;
  if (!probeInFlight) probeInFlight=runProbe({budget}).finally(()=>{probeInFlight=null});
  return probeInFlight;
}
export function registerAiHealthRoutes(app, {requireAdmin,redis}) {
  app.get('/api/admin/ai/health', requireAdmin, async (_req, res, next) => {
    try { res.set('Cache-Control', 'no-store'); res.json(await probeAiProvider({budget:createProviderBudget(redis)})); }
    catch (e) { next(e) }
  });
}
