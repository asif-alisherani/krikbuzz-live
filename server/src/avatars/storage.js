import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

/**
 * Local-file avatar storage (AVATAR_STORAGE=local). Processed avatars are
 * always WebP; files are named `<userId>-<version>.webp` so the existing
 * `?v=<version>` cache-busting URL contract keeps working. All helpers are
 * fail-safe: storage problems never break the database-backed flow.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function avatarDir() {
  return process.env.AVATAR_STORAGE_DIR || 'data/avatars';
}

function avatarFiles(dir, userId) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.startsWith(`${userId}-`) && f.endsWith('.webp'));
}

export function saveAvatarFile(userId, version, data) {
  if (!UUID.test(userId || '') || !UUID.test(version || '') || !Buffer.isBuffer(data) || !data.length) return false;
  try {
    const dir = avatarDir();
    mkdirSync(dir, {recursive: true});
    for (const f of avatarFiles(dir, userId)) rmSync(join(dir, f), {force: true});
    writeFileSync(join(dir, `${userId}-${version}.webp`), data);
    return true;
  } catch { return false; }
}

export function readAvatarFile(userId, version) {
  if (!UUID.test(userId || '')) return null;
  try {
    const dir = avatarDir();
    const files = avatarFiles(dir, userId);
    const match = (version && UUID.test(version))
      ? files.find(f => f === `${userId}-${version}.webp`)
      : files[0];
    return match ? readFileSync(join(dir, match)) : null;
  } catch { return null; }
}

export function deleteAvatarFiles(userId) {
  if (!UUID.test(userId || '')) return 0;
  let removed = 0;
  try {
    const dir = avatarDir();
    for (const f of avatarFiles(dir, userId)) { rmSync(join(dir, f), {force: true}); removed++; }
  } catch {}
  return removed;
}
