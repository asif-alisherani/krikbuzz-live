const DAY = 86_400_000;

/**
 * Retention sweeps for high-volume operational tables. Each sweep is
 * independent: a missing model or a failed delete is logged and skipped so
 * one bad table never blocks the rest. With dryRun, rows are counted only.
 */
export async function runRetentionCleanup(db, {now = new Date(), dryRun = false, logger = console} = {}) {
  const results = {};
  const sweep = async (name, accessor, where) => {
    const model = db?.[accessor];
    if (!model?.deleteMany && !(dryRun && model?.count)) { results[name] = null; return; }
    try {
      if (dryRun) { results[name] = await model.count({where}); return; }
      const deleted = await model.deleteMany({where});
      results[name] = deleted?.count ?? null;
    } catch (error) {
      logger.warn?.(`[retention] ${name} sweep failed: ${error.message}`);
      results[name] = null;
    }
  };

  await sweep('outbox_events', 'outboxEvent', {dispatched_at: {not: null, lt: new Date(now.getTime() - 30 * DAY)}});
  await sweep('ai_usage_logs', 'aIUsageLog', {created_at: {lt: new Date(now.getTime() - 90 * DAY)}});
  await sweep('login_attempts', 'loginAttempt', {created_at: {lt: new Date(now.getTime() - 90 * DAY)}});
  await sweep('password_reset_tokens', 'passwordResetToken', {OR: [
    {used_at: {not: null, lt: new Date(now.getTime() - 7 * DAY)}},
    {expires_at: {lt: new Date(now.getTime() - 7 * DAY)}}
  ]});
  await sweep('user_session_revocations', 'userSessionRevocation', {expires_at: {lt: now}});
  // push_deliveries has no Prisma model (the push worker uses raw SQL), so
  // sweep it in SQL when the accessor is unavailable.
  if (db?.pushDelivery?.deleteMany) {
    await sweep('push_deliveries', 'pushDelivery', {OR: [
      {delivered_at: {lt: new Date(now.getTime() - 30 * DAY)}},
      {failed_at: {lt: new Date(now.getTime() - 30 * DAY)}}
    ]});
  } else if (typeof db?.$executeRaw === 'function') {
    try {
      results.push_deliveries = dryRun
        ? Number((await db.$queryRaw`SELECT COUNT(*)::int AS n FROM push_deliveries WHERE delivered_at < ${new Date(now.getTime() - 30 * DAY)} OR failed_at < ${new Date(now.getTime() - 30 * DAY)}`)?.[0]?.n ?? 0)
        : await db.$executeRaw`DELETE FROM push_deliveries WHERE delivered_at < ${new Date(now.getTime() - 30 * DAY)} OR failed_at < ${new Date(now.getTime() - 30 * DAY)}`;
    } catch (error) {
      logger.warn?.(`[retention] push_deliveries sweep failed: ${error.message}`);
      results.push_deliveries = null;
    }
  } else {
    results.push_deliveries = null;
  }
  await sweep('user_notifications', 'userNotification', {read_at: {not: null, lt: new Date(now.getTime() - 90 * DAY)}});
  return results;
}
