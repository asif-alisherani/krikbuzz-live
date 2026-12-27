import {acquireWorkerLock} from '../supervisor/worker-lock.js';
import {connectHeartbeatReporter} from '../admin/heartbeat.js';
import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {runRetentionCleanup} from './cleanup.js';

await acquireWorkerLock('retention');
const db = new PrismaClient();
const monitor = connectHeartbeatReporter('retention');
const intervalMs = Math.max(60_000, Number(process.env.RETENTION_INTERVAL_MS) || 3_600_000);
const daysFromEnv = name => { const raw = process.env[name]; if (raw === undefined || raw === '') return undefined; const n = Number(raw); return Number.isSafeInteger(n) && n >= 0 ? n : undefined; };
const retentionDays = {
  outboxEvents: daysFromEnv('RETENTION_OUTBOX_DAYS'),
  aiUsageLogs: daysFromEnv('RETENTION_AI_USAGE_DAYS'),
  loginAttempts: daysFromEnv('RETENTION_LOGIN_ATTEMPTS_DAYS'),
  passwordResetTokens: daysFromEnv('RETENTION_PASSWORD_RESET_TOKEN_DAYS'),
  pushDeliveries: daysFromEnv('RETENTION_PUSH_DELIVERIES_DAYS'),
  userNotifications: daysFromEnv('RETENTION_NOTIFICATIONS_DAYS'),
  chatMessages: daysFromEnv('RETENTION_CHAT_DAYS'),
  matchReactions: daysFromEnv('RETENTION_REACTIONS_DAYS'),
  matchPollVotes: daysFromEnv('RETENTION_POLLS_DAYS'),
  customMatchPollVotes: daysFromEnv('RETENTION_POLLS_DAYS')
};
let stopping = false, timer;

async function tick() {
  if (stopping) return;
  try {
    const results = await runRetentionCleanup(db, {retentionDays,dryRun:process.env.RETENTION_DELETE_ENABLED!=='true'});
    console.log('[retention] cleanup complete', JSON.stringify(results));
    monitor.success();
  } catch (error) {
    console.error('[retention] cleanup failed:', error.message);
    monitor.failure();
  }
  if (!stopping) timer = setTimeout(tick, intervalMs);
}

async function stop() {
  if (stopping) return;
  stopping = true;
  monitor.close();
  clearTimeout(timer);
  const deadline = setTimeout(() => process.exit(1), 15000);
  deadline.unref();
  try { await db.$disconnect(); clearTimeout(deadline); process.exit(0); }
  catch { process.exit(1); }
}

process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
console.log(`Retention cleanup worker started (interval ${intervalMs}ms)`);
void tick();
