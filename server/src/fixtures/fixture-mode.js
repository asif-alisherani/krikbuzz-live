/**
 * Effective fixture mode for the simulator.
 *
 * Precedence: an explicit admin setting (fixture_mode_settings row id=1)
 * wins; otherwise the historical latch applies (env FICTIONAL_FIXTURES_ENABLED
 * or any previous fictional cycle). This is what makes switch-back possible:
 * once an admin sets STANDARD, the simulator stops planning fictional
 * fixtures from the next cycle even though fictional cycles exist in history.
 */
export async function resolveFixtureMode(db, {envFictional = false, priorFictional = false} = {}) {
  let setting = null;
  if (typeof db?.fixtureModeSetting?.findUnique === 'function') {
    try {
      setting = await db.fixtureModeSetting.findUnique({where: {id: 1}, select: {fictional_enabled: true, updated_at: true, updated_by: true}});
    } catch { setting = null; }
  }
  if (setting) {
    return {fictional: Boolean(setting.fictional_enabled), source: 'admin-setting', updatedAt: setting.updated_at ?? null, updatedBy: setting.updated_by ?? null};
  }
  if (envFictional) return {fictional: true, source: 'env', updatedAt: null, updatedBy: null};
  if (priorFictional) return {fictional: true, source: 'prior-fictional-cycle', updatedAt: null, updatedBy: null};
  return {fictional: false, source: 'standard', updatedAt: null, updatedBy: null};
}

export async function setFixtureMode(db, fictionalEnabled, adminId = null) {
  return db.fixtureModeSetting.upsert({
    where: {id: 1},
    create: {id: 1, fictional_enabled: Boolean(fictionalEnabled), updated_by: adminId},
    update: {fictional_enabled: Boolean(fictionalEnabled), updated_by: adminId, updated_at: new Date()}
  });
}
