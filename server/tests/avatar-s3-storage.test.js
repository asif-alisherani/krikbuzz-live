import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createS3AvatarStorage, s3ConfigFromEnv, s3Configured} from '../src/avatars/s3-storage.js';

const USER = '33333333-3333-4333-8333-333333333333';
const VERSION = '44444444-4444-4444-8444-444444444444';
const now = () => new Date('2026-01-15T10:30:00Z');
const baseEnv = {
  S3_BUCKET: 'krikbuzz-avatars',
  S3_REGION: 'eu-west-1',
  S3_ACCESS_KEY_ID: 'AKIDEXAMPLE',
  S3_SECRET_ACCESS_KEY: 'secretkeyexample'
};

function recorder(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({url: String(url), method: init.method, headers: init.headers, body: init.body});
    return handler(String(url), init);
  };
  return {calls, fetchImpl};
}
const okResponse = (body = '') => ({ok: true, status: 200, text: async () => body, arrayBuffer: async () => new TextEncoder().encode(body).buffer});

test('s3 config: defaults, path-style flag and configured check', () => {
  assert.deepEqual(s3ConfigFromEnv({}), {
    bucket: '', region: 'us-east-1', endpoint: '', accessKeyId: '', secretAccessKey: '', forcePathStyle: false, prefix: 'avatars'
  });
  assert.equal(s3Configured({}), false);
  assert.equal(s3Configured(baseEnv), true);
  assert.equal(s3Configured({...baseEnv, S3_BUCKET: ''}), false);
});

test('save uses virtual-host addressing on AWS and signs the request', async () => {
  const {calls, fetchImpl} = recorder(async () => okResponse());
  const storage = createS3AvatarStorage({env: baseEnv, fetchImpl, now});
  assert.equal(await storage.save(USER, VERSION, Buffer.from('webp-bytes')), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].url, `https://krikbuzz-avatars.s3.eu-west-1.amazonaws.com/avatars/${USER}-${VERSION}.webp`);
  const auth = calls[0].headers.Authorization;
  assert.match(auth, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20260115\/eu-west-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.equal(calls[0].headers['x-amz-date'], '20260115T103000Z');
  assert.equal(calls[0].headers['content-type'], 'image/webp');
  assert.equal(calls[0].body.toString(), 'webp-bytes');
});

test('save uses path-style addressing with a custom endpoint (MinIO-style)', async () => {
  const {calls, fetchImpl} = recorder(async () => okResponse());
  const env = {...baseEnv, S3_ENDPOINT: 'http://minio.local:9000/', S3_FORCE_PATH_STYLE: 'true'};
  const storage = createS3AvatarStorage({env, fetchImpl, now});
  await storage.save(USER, VERSION, Buffer.from('x'));
  assert.equal(calls[0].url, `http://minio.local:9000/krikbuzz-avatars/avatars/${USER}-${VERSION}.webp`);
});

test('save validates ids and surfaces HTTP failures', async () => {
  const {calls, fetchImpl} = recorder(async () => ({ok: false, status: 500, text: async () => 'err', arrayBuffer: async () => new ArrayBuffer(0)}));
  const storage = createS3AvatarStorage({env: baseEnv, fetchImpl, now});
  assert.equal(await storage.save('not-a-uuid', VERSION, Buffer.from('x')), false);
  assert.equal(await storage.save(USER, VERSION, Buffer.alloc(0)), false);
  assert.equal(calls.length, 0);
  await assert.rejects(() => storage.save(USER, VERSION, Buffer.from('x')), /HTTP 500/);
});

test('read returns bytes, maps 404 to null and resolves latest version via listing', async () => {
  const {calls, fetchImpl} = recorder(async (url, init) => {
    if (url.includes('list-type=2')) return okResponse(`<ListBucketResult><Contents><Key>avatars/${USER}-${VERSION}.webp</Key></Contents></ListBucketResult>`);
    if (init.method === 'GET' && url.includes(USER) && url.endsWith('.webp')) return okResponse('imgbytes');
    return {ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0)};
  });
  const storage = createS3AvatarStorage({env: baseEnv, fetchImpl, now});
  assert.equal((await storage.read(USER, VERSION)).toString(), 'imgbytes');
  assert.equal((await storage.read(USER, null)).toString(), 'imgbytes');
  assert.equal(await storage.read('99999999-9999-4999-8999-999999999999', VERSION), null);
  assert.equal(await storage.read('bad-id', VERSION), null);
  assert.ok(calls.length >= 3);
});

test('remove deletes every version of a user via listing', async () => {
  const other = '55555555-5555-4555-8555-555555555555';
  const {calls, fetchImpl} = recorder(async (url, init) => {
    if (url.includes('list-type=2')) return okResponse(`<ListBucketResult><Contents><Key>avatars/${USER}-${VERSION}.webp</Key></Contents><Contents><Key>avatars/${USER}-${other}.webp</Key></Contents></ListBucketResult>`);
    return okResponse();
  });
  const storage = createS3AvatarStorage({env: baseEnv, fetchImpl, now});
  assert.equal(await storage.remove(USER), 2);
  const deletes = calls.filter(c => c.method === 'DELETE');
  assert.equal(deletes.length, 2);
  assert.ok(deletes[0].url.includes(`${USER}-${VERSION}.webp`));
  assert.equal(await storage.remove('bad-id'), 0);
});
