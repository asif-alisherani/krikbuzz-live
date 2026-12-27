import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveAvatarFile, readAvatarFile, deleteAvatarFiles} from '../src/avatars/storage.js';
import {probeAiProvider} from '../src/ai/service-gate.js';

const USER = '88888888-8888-4888-8888-888888888888';
const VERSION = '99999999-9999-4999-8999-999999999999';

test('local avatar storage round-trips and cleans up by user', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-avatars-'));
  const previous = process.env.AVATAR_STORAGE_DIR;
  process.env.AVATAR_STORAGE_DIR = dir;
  try {
    const data = Buffer.from('fake-webp-bytes');
    assert.equal(saveAvatarFile(USER, VERSION, data), true);
    assert.deepEqual(readAvatarFile(USER, VERSION), data);
    assert.deepEqual(readAvatarFile(USER, null), data);
    assert.equal(readAvatarFile(USER, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), null);
    assert.equal(saveAvatarFile('../escape', VERSION, data), false);
    assert.equal(readAvatarFile('../../etc/passwd', null), null);
    assert.equal(deleteAvatarFiles(USER), 1);
    assert.equal(readAvatarFile(USER, null), null);
    assert.equal(deleteAvatarFiles(USER), 0);
  } finally {
    if (previous === undefined) delete process.env.AVATAR_STORAGE_DIR;
    else process.env.AVATAR_STORAGE_DIR = previous;
    rmSync(dir, {recursive: true, force: true});
  }
});

test('provider probe reports not_configured without keys', async () => {
  const saved = {};
  for (const key of ['AICREDITS_API_KEY', 'AI_API_KEY', 'GEMINI_API_KEY']) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  try {
    const result = await probeAiProvider({force: true});
    assert.equal(result.status, 'not_configured');
    assert.ok(result.provider);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
