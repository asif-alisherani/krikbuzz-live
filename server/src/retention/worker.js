import {acquireWorkerLock} from '../supervisor/worker-lock.js';
import {connectHeartbeatReporter} from '../admin/heartbeat.js';
import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {runRetentionCleanup} from './cleanup.js';

await acquireWorkerLock('retention');
const db = new PrismaClient();
const monitor = connectHeartbeatReporter('retention-worker');
const intervalMs = Math.max(60_000, Number(process.env.RETENTION_INTERVAL_MS) || 3_600_000);
let stopping = false, timer;

async function tick() {
  if (stopping) return;
  try {
    const results = await runRetentionCleanup(db);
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
