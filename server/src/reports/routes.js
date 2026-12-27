import {z} from 'zod';

const uuid = s => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const REASONS = ['SPAM', 'HARASSMENT', 'HATE', 'OTHER'];
const STATUSES = ['OPEN', 'REVIEWED', 'ACTIONED', 'DISMISSED'];

/** Fan reporting of abusive chat users, with an admin review queue. */
export function registerUserReports(app, {db, requireFan, requireAdmin, fail}) {
  app.post('/api/reports', requireFan, async (req, res, next) => {
    try {
      const parsed = z.object({
        targetUserId: z.string().refine(uuid, 'targetUserId must be a uuid'),
        chatMessageId: z.string().refine(uuid, 'chatMessageId must be a uuid').optional(),
        reason: z.enum(REASONS),
        details: z.string().trim().max(500).optional()
      }).strict().safeParse(req.body);
      if (!parsed.success) return fail(res, 400, 'INVALID_INPUT', 'Choose who to report and a valid reason.');
      if (parsed.data.targetUserId === req.fan.id) return fail(res, 400, 'INVALID_REPORT', 'You cannot report yourself.');
      const target = await db.user.findUnique({where: {id: parsed.data.targetUserId}, select: {id: true}});
      if (!target) return fail(res, 404, 'USER_NOT_FOUND', 'The user being reported was not found.');
      const report = await db.userReport.create({data: {
        reporter_id: req.fan.id,
        target_user_id: parsed.data.targetUserId,
        chat_message_id: parsed.data.chatMessageId ?? null,
        reason: parsed.data.reason,
        details: parsed.data.details ?? null
      }});
      res.status(201).json({report: {id: report.id, status: report.status, createdAt: report.created_at}});
    } catch (e) { next(e) }
  });

  app.get('/api/admin/reports', requireAdmin, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const status = req.query.status;
      if (status !== undefined && !STATUSES.includes(status)) return fail(res, 400, 'INVALID_STATUS', 'Choose a valid report status.');
      const rows = await db.userReport.findMany({where: {...(status ? {status} : {})}, orderBy: {created_at: 'desc'}, take: 100});
      const names = new Map();
      await Promise.all([...new Set(rows.flatMap(r => [r.reporter_id, r.target_user_id]))].map(async id => {
        try { const u = await db.user.findUnique({where: {id}, select: {id: true, display_name: true}}); if (u) names.set(id, u.display_name); } catch {}
      }));
      res.json({reports: rows.map(r => ({
        id: r.id,
        reporterId: r.reporter_id,
        reporterName: names.get(r.reporter_id) ?? null,
        targetUserId: r.target_user_id,
        targetName: names.get(r.target_user_id) ?? null,
        chatMessageId: r.chat_message_id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.created_at
      }))});
    } catch (e) { next(e) }
  });

  app.patch('/api/admin/reports/:id', requireAdmin, async (req, res, next) => {
    try {
      if (!uuid(req.params.id)) return fail(res, 404, 'REPORT_NOT_FOUND', 'Report not found.');
      const parsed = z.object({status: z.enum(STATUSES)}).strict().safeParse(req.body);
      if (!parsed.success) return fail(res, 400, 'INVALID_INPUT', 'Choose a valid report status.');
      const existing = await db.userReport.findUnique({where: {id: req.params.id}});
      if (!existing) return fail(res, 404, 'REPORT_NOT_FOUND', 'Report not found.');
      const updated = await db.userReport.update({where: {id: req.params.id}, data: {status: parsed.data.status, updated_at: new Date()}});
      try {
        await db.adminAuditEvent?.create({data: {
          admin_id: req.admin.id,
          target_user_id: existing.target_user_id,
          action: `REPORT_${parsed.data.status}`,
          target_version: existing.id,
          reason: `Report ${existing.id} (${existing.reason}) marked ${parsed.data.status}`
        }});
      } catch {}
      res.json({report: {id: updated.id, status: updated.status}});
    } catch (e) { next(e) }
  });
}
