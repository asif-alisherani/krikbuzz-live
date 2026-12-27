import {createHash, createHmac} from 'node:crypto';

/**
 * S3-compatible object storage for avatars (AVATAR_STORAGE=s3).
 *
 * Minimal SigV4-signed REST client (PUT/GET/DELETE/LIST) over global fetch —
 * no AWS SDK dependency. Works with AWS S3 and S3-compatible stores
 * (MinIO, Garage, R2 via custom endpoint). Object keys mirror the local-file
 * layout (`<prefix>/<userId>-<version>.webp`) so the existing
 * `/api/avatars/<id>?v=<version>` URL contract is unchanged; the API proxies
 * bytes with the same headers as the database/local modes.
 *
 * Environment: S3_BUCKET (required), S3_REGION (default us-east-1),
 * S3_ENDPOINT (optional custom endpoint), S3_ACCESS_KEY_ID +
 * S3_SECRET_ACCESS_KEY (required), S3_FORCE_PATH_STYLE=true for MinIO-style
 * path addressing, S3_PREFIX (default "avatars").
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256 = data => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const amzDate = date => date.toISOString().replace(/[:-]|\.\d{3}/g, '');

export function s3ConfigFromEnv(env = process.env) {
  return {
    bucket: (env.S3_BUCKET || '').trim(),
    region: (env.S3_REGION || 'us-east-1').trim() || 'us-east-1',
    endpoint: (env.S3_ENDPOINT || '').trim().replace(/\/+$/, ''),
    accessKeyId: (env.S3_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
    prefix: (env.S3_PREFIX || 'avatars').trim().replace(/^\/+|\/+$/g, '') || 'avatars'
  };
}

export function s3Configured(env = process.env) {
  const config = s3ConfigFromEnv(env);
  return Boolean(config.bucket && config.accessKeyId && config.secretAccessKey);
}

function objectUrl(config, key) {
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');
  if (config.endpoint) {
    const base = new URL(config.endpoint);
    if (config.forcePathStyle) return `${config.endpoint}/${config.bucket}/${encodedKey}`;
    base.host = `${config.bucket}.${base.host}`;
    return `${base.origin}/${encodedKey}`;
  }
  return `https://${config.bucket}.s3.${config.region}.amazonaws.com/${encodedKey}`;
}

function listUrl(config) {
  if (config.endpoint && config.forcePathStyle) return `${config.endpoint}/${config.bucket}`;
  if (config.endpoint) { const base = new URL(config.endpoint); base.host = `${config.bucket}.${base.host}`; return base.origin; }
  return `https://${config.bucket}.s3.${config.region}.amazonaws.com`;
}

function signHeaders(config, {method, url, contentType = null, now}) {
  const parsed = new URL(url);
  const date = amzDate(now), dateStamp = date.slice(0, 8);
  const payloadHash = 'UNSIGNED-PAYLOAD';
  const headers = {host: parsed.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': date};
  if (contentType) headers['content-type'] = contentType;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map(name => `${name}:${headers[name]}\n`).join('');
  const canonicalQuery = [...parsed.searchParams.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const canonicalRequest = [method, decodeURI(parsed.pathname), canonicalQuery, canonicalHeaders, names.join(';'), payloadHash].join('\n');
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, sha256(canonicalRequest)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, dateStamp), config.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`
  };
}

const xmlUnescape = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function createS3AvatarStorage({env = process.env, fetchImpl = fetch, now = () => new Date()} = {}) {
  const config = s3ConfigFromEnv(env);
  const keyFor = (userId, version) => `${config.prefix}/${userId}-${version}.webp`;

  async function request(method, url, {body = null, contentType = null} = {}) {
    const headers = signHeaders(config, {method, url, contentType, now: now()});
    if (contentType) headers['content-type'] = contentType;
    return fetchImpl(url, {method, headers, body});
  }

  async function listKeys(userId) {
    const query = new URLSearchParams({'list-type': '2', prefix: `${config.prefix}/${userId}-`});
    const res = await request('GET', `${listUrl(config)}/?${query}`);
    if (!res.ok) throw Error(`Avatar object listing failed (HTTP ${res.status})`);
    const xml = await res.text();
    return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map(m => xmlUnescape(m[1]));
  }

  return {
    config,
    async save(userId, version, data) {
      if (!UUID.test(userId || '') || !UUID.test(version || '') || !Buffer.isBuffer(data) || !data.length) return false;
      const res = await request('PUT', objectUrl(config, keyFor(userId, version)), {body: data, contentType: 'image/webp'});
      if (!res.ok) throw Error(`Avatar upload to object storage failed (HTTP ${res.status})`);
      return true;
    },
    async read(userId, version) {
      if (!UUID.test(userId || '')) return null;
      let key;
      if (version && UUID.test(version)) key = keyFor(userId, version);
      else {
        const keys = await listKeys(userId).catch(() => []);
        key = keys.find(k => k.endsWith('.webp')) || null;
      }
      if (!key) return null;
      const res = await request('GET', objectUrl(config, key));
      if (res.status === 404) return null;
      if (!res.ok) throw Error(`Avatar download from object storage failed (HTTP ${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async remove(userId, version = null) {
      if (!UUID.test(userId || '')) return 0;
      const keys = version && UUID.test(version) ? [keyFor(userId, version)] : await listKeys(userId).catch(() => []);
      let removed = 0;
      for (const key of keys) {
        const res = await request('DELETE', objectUrl(config, key));
        if (res.ok || res.status === 404) removed++;
        else throw Error(`Avatar object deletion failed (HTTP ${res.status})`);
      }
      return removed;
    }
  };
}
