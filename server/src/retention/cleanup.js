const DAY = 86_400_000;

/**
 * Retention sweeps for high-volume and behavioural tables. Each sweep is
 * independent: a missing model or a failed delete is logged and skipped so
 * one bad table never blocks the rest. With dryRun, rows are counted only.
 *
 * Periods (days) come from `retentionDays`; 0 disables that sweep. Defaults:
 * outbox/push deliveries 30d, AI usage/login attempts/notifications/chat 90d,
 * reactions and poll votes 180d. Chat messages keep their report snapshots
 * (UserReport stores text), so sweeping old chat does not erase report
 * evidence, only the live message rows.
 */
export async function runRetentionCleanup(db, {now = new Date(), dryRun = false, logger = console, retentionDays = {}} = {}) {
  const results = {};
  const days = (name, fallback) => {
    const value = retentionDays[name];
    if (value === 0) return 0;
    return Number.isSafeInteger(value) && value > 0 ? value : fallback;
  };
  const cutoff = d => new Date(now.getTime() - d * DAY);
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
  const sweepDays = async (name, accessor, key, fallback, whereForCutoff) => {
    const d = days(key, fallback);
    if (d === 0) { results[name] = 'disabled'; return; }
    await sweep(name, accessor, whereForCutoff(cutoff(d)));
  };

  await sweepDays('outbox_events', 'outboxEvent', 'outboxEvents', 30, lt => ({dispatched_at: {not: null, lt},last_error_code:null}));
  await sweepDays('ai_usage_logs', 'aIUsageLog', 'aiUsageLogs', 90, lt => ({created_at: {lt}}));
  await sweepDays('login_attempts', 'loginAttempt', 'loginAttempts', 90, lt => ({created_at: {lt}}));
  await sweepDays('password_reset_tokens', 'passwordResetToken', 'passwordResetTokens', 7, lt => ({OR: [
    {used_at: {not: null, lt}},
    {expires_at: {lt}}
  ]}));
  await sweep('user_session_revocations', 'userSessionRevocation', {expires_at: {lt: now}});
  // push_deliveries has no Prisma model (the push worker uses raw SQL), so
  // sweep it in SQL when the accessor is unavailable.
  const pushDays = days('pushDeliveries', 30);
  if (pushDays === 0) {
    results.push_deliveries = 'disabled';
  } else if (db?.pushDelivery?.deleteMany) {
    await sweep('push_deliveries', 'pushDelivery', {OR: [
      {delivered_at: {lt: cutoff(pushDays)}},
      {failed_at: {lt: cutoff(pushDays)}}
    ]});
  } else if (typeof db?.$executeRaw === 'function') {
    try {
      results.push_deliveries = dryRun
        ? Number((await db.$queryRaw`SELECT COUNT(*)::int AS n FROM push_deliveries WHERE delivered_at < ${cutoff(pushDays)} OR failed_at < ${cutoff(pushDays)}`)?.[0]?.n ?? 0)
        : await db.$executeRaw`DELETE FROM push_deliveries WHERE delivered_at < ${cutoff(pushDays)} OR failed_at < ${cutoff(pushDays)}`;
    } catch (error) {
      logger.warn?.(`[retention] push_deliveries sweep failed: ${error.message}`);
      results.push_deliveries = null;
    }
  } else {
    results.push_deliveries = null;
  }
  await sweepDays('user_notifications', 'userNotification', 'userNotifications', 90, lt => ({read_at: {not: null, lt}}));
  await sweepDays('chat_messages', 'chatMessage', 'chatMessages', 90, lt => ({created_at: {lt}}));
  await sweepDays('match_reactions', 'matchReaction', 'matchReactions', 180, lt => ({created_at: {lt}}));
  await sweepDays('match_poll_votes', 'matchPollVote', 'matchPollVotes', 180, lt => ({created_at: {lt}}));
  await sweepDays('custom_match_poll_votes', 'customMatchPollVote', 'customMatchPollVotes', 180, lt => ({created_at: {lt}}));
  return results;
}
