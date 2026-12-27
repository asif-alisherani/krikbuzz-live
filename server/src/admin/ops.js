import {readWorkerHeartbeat} from './heartbeat.js';
import {readProviderBudgetConfig} from '../ai/provider-budget.js';
import {resolveAiConfig} from '../ai/provider.js';
import {serviceMode} from './service-policy.js';

/**
 * Operations health snapshot for administrators: dependency checks, queue
 * depths, worker heartbeats, AI provider/budget summary (never the API key)
 * and calibration freshness, plus derived alerts. Every section is guarded
 * independently so partial outages report nulls instead of failing the call.
 * Pairs with scripts/ops-alert-check.mjs for webhook alerting.
 */
const SERVICES = ['simulator', 'outbox', 'ai-worker', 'push', 'retention'];

function threshold(env, name, fallback) {
  const n = Number(env[name]);
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

export function opsThresholds(env = process.env) {
  return {
    outboxPending: threshold(env, 'OPS_OUTBOX_ALERT_THRESHOLD', 1000),
    commentaryPending: threshold(env, 'OPS_COMMENTARY_PENDING_ALERT_THRESHOLD', 500),
    commentaryFailed: threshold(env, 'OPS_COMMENTARY_FAILED_ALERT_THRESHOLD', 50)
  };
}

export function evaluateOpsAlerts(snapshot, thresholds = opsThresholds()) {
  const alerts = [];
  if (snapshot.database?.ok === false) alerts.push({severity: 'critical', code: 'DATABASE_UNAVAILABLE', message: 'Database health check failed.'});
  if (snapshot.redis?.ok === false) alerts.push({severity: 'critical', code: 'REDIS_UNAVAILABLE', message: 'Redis health check failed.'});
  const queues = snapshot.queues || {};
  if (typeof queues.outboxPending === 'number' && queues.outboxPending > thresholds.outboxPending)
    alerts.push({severity: 'warn', code: 'OUTBOX_BACKLOG', message: `${queues.outboxPending} outbox events are waiting to be dispatched.`});
  if (typeof queues.commentaryPending === 'number' && queues.commentaryPending > thresholds.commentaryPending)
    alerts.push({severity: 'warn', code: 'COMMENTARY_BACKLOG', message: `${queues.commentaryPending} commentary jobs are pending.`});
  if (typeof queues.commentaryFailed === 'number' && queues.commentaryFailed > thresholds.commentaryFailed)
    alerts.push({severity: 'warn', code: 'COMMENTARY_FAILURES', message: `${queues.commentaryFailed} commentary jobs have failed.`});
  for (const service of SERVICES) {
    const heartbeat = snapshot.services?.[service];
    if (!heartbeat) alerts.push({severity: 'warn', code: 'SERVICE_HEARTBEAT_MISSING', service, message: `${service} worker has not reported a heartbeat.`});
    else if (heartbeat.state === 'stale') alerts.push({severity: 'warn', code: 'SERVICE_HEARTBEAT_STALE', service, message: `${service} worker heartbeat is stale.`});
    else if (heartbeat.state === 'degraded') alerts.push({severity: 'warn', code: 'SERVICE_DEGRADED', service, message: `${service} worker reported a recent failure.`});
    if (heartbeat?.mode && snapshot.expected?.mode && heartbeat.mode !== snapshot.expected.mode)
      alerts.push({severity: 'warn', code: 'SERVICE_MODE_MISMATCH', service, message: `${service} worker is running in ${heartbeat.mode} mode but the API expects ${snapshot.expected.mode}.`});
    const policyVersion = heartbeat?.simulator?.policyVersion;
    if (service === 'simulator' && policyVersion != null && snapshot.expected?.simulatorPolicyVersion != null && policyVersion !== snapshot.expected.simulatorPolicyVersion)
      alerts.push({severity: 'warn', code: 'SERVICE_POLICY_VERSION_MISMATCH', service, message: `Simulator is on policy version ${policyVersion} but the database is at version ${snapshot.expected.simulatorPolicyVersion}.`});
  }
  return alerts;
}

export function registerOps(app, {db, redis, requireAdmin, aiConfigured = false} = {}) {
  app.get('/api/admin/ops', requireAdmin, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const checkedAt = new Date().toISOString();
      const safe = async fn => { try { return await fn(); } catch { return null; } };

      let database = {ok: false, sizeBytes: null};
      const sizeRows = await safe(() => db.$queryRaw`SELECT pg_database_size(current_database()) AS size_bytes`);
      if (Array.isArray(sizeRows)) database = {ok: true, sizeBytes: sizeRows[0]?.size_bytes != null ? Number(sizeRows[0].size_bytes) : null};

      let redisInfo = {ok: false, latencyMs: null};
      if (redis?.isReady) {
        const started = Date.now();
        try { await redis.ping(); redisInfo = {ok: true, latencyMs: Date.now() - started}; } catch { /* reported below */ }
      }

      const [outboxPending, commentaryPending, commentaryFailed] = await Promise.all([
        safe(() => db.outboxEvent?.count({where: {dispatched_at: null}})),
        safe(() => db.commentary?.count({where: {ai_job_status: 'PENDING'}})),
        safe(() => db.commentary?.count({where: {ai_job_status: 'FAILED'}}))
      ]);
      const pushRows = await safe(() => db.$queryRaw`SELECT COUNT(*)::int AS n FROM push_deliveries WHERE delivered_at IS NULL AND failed_at IS NULL`);
      const pushPending = Array.isArray(pushRows) && pushRows[0]?.n != null ? Number(pushRows[0].n) : null;

      const services = {};
      for (const service of SERVICES) services[service] = await safe(() => readWorkerHeartbeat(redis, service));

      let ai = {provider: 'unknown', model: null, configured: Boolean(aiConfigured), budget: null};
      try {
        const config = resolveAiConfig();
        const budget = readProviderBudgetConfig();
        ai = {
          provider: config.provider || 'unknown',
          model: config.model || null,
          configured: Boolean(config.apiKey || aiConfigured),
          budget: {rpm: budget.rpm, rpd: budget.rpd, interactiveRpm: budget.interactiveRpm, interactiveRpd: budget.interactiveRpd, namespace: budget.namespace}
        };
      } catch { /* keep the unknown summary */ }

      const latestCalibration = await safe(() => db.winProbabilityCalibration?.findFirst?.({orderBy: {created_at: 'desc'}, select: {created_at: true, sample_size: true}}));
      const calibration = latestCalibration ? {fittedAt: latestCalibration.created_at, sampleSize: latestCalibration.sample_size} : null;

      const policyRow = await safe(() => db.servicePolicy?.findUnique?.({where: {service_key: 'simulator'}, select: {version: true}}));
      const expected = {mode: serviceMode(), simulatorPolicyVersion: typeof policyRow?.version === 'number' ? policyRow.version : null};
      const snapshot = {
        checkedAt,
        expected,
        database,
        redis: redisInfo,
        queues: {
          outboxPending: typeof outboxPending === 'number' ? outboxPending : null,
          commentaryPending: typeof commentaryPending === 'number' ? commentaryPending : null,
          commentaryFailed: typeof commentaryFailed === 'number' ? commentaryFailed : null,
          pushPending
        },
        services,
        ai,
        calibration
      };
      const alerts = evaluateOpsAlerts(snapshot);
      const status = alerts.some(alert => alert.severity === 'critical') ? 'critical' : alerts.length ? 'degraded' : 'ok';
      res.json({...snapshot, status, alerts});
    } catch (error) { next(error); }
  });
}
