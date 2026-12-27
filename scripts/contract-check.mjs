/**
 * Evaluator-style contract check for Krikbuzz Live (problem statement).
 *
 * Usage (against a running deployment, e.g. the public HTTPS origin's API):
 *   node scripts/contract-check.mjs [baseUrl] [--chat] [--abuse]
 *   CONTRACT_ADMIN_EMAIL=... CONTRACT_ADMIN_PASSWORD=... \
 *     node scripts/contract-check.mjs https://your-live-origin --chat
 *
 * Creates one disposable fan account and (with --chat) a few chat messages.
 * Never point this at a database you care about without expecting that
 * throwaway user. Exit code 1 only when a contract check FAILs; WARNs are
 * diagnostics (skipped optional probes, AI-coverage observations).
 */
import WebSocket from 'ws';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const flags = new Set(process.argv.slice(2).filter(a => a.startsWith('--')));
const BASE = (args[0] || process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');

let failures = 0, warnings = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};
const warn = (name, detail = '') => {
  console.log(`WARN  ${name}${detail ? ` — ${detail}` : ''}`);
  warnings++;
};

async function api(path, {method = 'GET', token, body} = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {'content-type': 'application/json', ...(token ? {authorization: `Bearer ${token}`} : {})},
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  return {status: res.status, data};
}

function collectWs(url, waitForBallMs) {
  return new Promise(resolve => {
    const balls = [];
    let ready = false, settled = false;
    const ws = new WebSocket(url);
    const finish = () => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch { /* already closed */ }
      resolve({balls, ready});
    };
    const timer = setTimeout(finish, waitForBallMs);
    ws.on('message', raw => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.type === 'ready') ready = true;
      if (msg.type === 'ball' && Number.isSafeInteger(msg.seq)) {
        balls.push(msg.seq);
        if (balls.length >= 2) { clearTimeout(timer); finish(); }
      }
    });
    ws.on('error', () => { clearTimeout(timer); finish(); });
    ws.on('close', () => { clearTimeout(timer); finish(); });
  });
}
const contiguous = seqs => seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1);

console.log(`Contract check against ${BASE}\n`);

// 1. Health
{
  const r = await api('/api/health');
  check('GET /api/health -> {"status":"ok"}', r.status === 200 && r.data?.status === 'ok', `HTTP ${r.status}`);
}

// 2. Auth: signup, duplicate, login, wrong password
const email = `contract${Date.now()}@example.com`;
const password = 'contract-pass-123';
let token;
{
  const r = await api('/api/auth/signup', {method: 'POST', body: {email, password, name: 'Contract Tester'}});
  token = r.data?.token;
  check('POST /api/auth/signup -> token + fan user', r.status === 201 && typeof token === 'string' && r.data?.user?.role === 'FAN', `HTTP ${r.status}`);
  const dup = await api('/api/auth/signup', {method: 'POST', body: {email, password, name: 'Contract Tester'}});
  check('duplicate signup rejected (409)', dup.status === 409, `HTTP ${dup.status}`);
  const login = await api('/api/auth/login', {method: 'POST', body: {email, password}});
  check('POST /api/auth/login -> token', login.status === 200 && typeof login.data?.token === 'string', `HTTP ${login.status}`);
  const wrong = await api('/api/auth/login', {method: 'POST', body: {email, password: 'wrong-password-1'}});
  check('wrong password rejected (401)', wrong.status === 401, `HTTP ${wrong.status}`);
}

// 3. Matches, snapshot, balls replay
let seq = 0;
{
  const r = await api('/api/matches');
  const demo = r.data?.matches?.find(m => m.id === 'demo');
  check('GET /api/matches includes demo', r.status === 200 && Boolean(demo), `HTTP ${r.status}`);
  const snap = await api('/api/matches/demo');
  seq = snap.data?.seq ?? 0;
  check('GET /api/matches/demo snapshot has integer seq', Number.isSafeInteger(seq), `seq=${seq}`);
  const since = Math.max(0, seq - 2);
  const balls = await api(`/api/matches/demo/balls?since=${since}`);
  const list = balls.data?.balls ?? [];
  const okOrder = list.length > 0 && list[0].seq === since + 1 && contiguous(list.map(b => b.seq))
    && list.every(b => b.type === 'ball');
  check('GET balls?since= replays missed balls in order', balls.status === 200 && okOrder,
    `${list.length} balls from since=${since}`);
  // AI commentary coverage probe (diagnostic, not a hard fail: budget/quota may defer)
  const recent = list.slice(-10);
  const aiCount = recent.filter(b => b.commentary?.source === 'AI').length;
  if (recent.length && aiCount > 0) check(`AI commentary present (${aiCount}/${recent.length} recent balls labelled AI)`, true);
  else warn('AI commentary coverage', 'no recent ball is labelled AI — is the ai worker running with a valid GEMINI_API_KEY and quota left today?');
}

// 4. WebSocket: replay-before-live ordering + reconnect catch-up
{
  const since = Math.max(0, seq - 2);
  const first = await collectWs(`${WS_BASE}/ws?matchId=demo&since=${since}`, 9000);
  check('WS connects and replays before live (ready seen)', first.ready, `${first.balls.length} ball(s)`);
  check('WS ball seqs strictly increasing by 1', first.balls.length > 0 && contiguous(first.balls),
    first.balls.join(','));
  if (first.balls.length) {
    const last = first.balls.at(-1);
    const second = await collectWs(`${WS_BASE}/ws?matchId=demo&since=${last}`, 9000);
    const okReconnect = second.balls.length === 0 || second.balls[0] === last + 1;
    check('WS reconnect with last seq gets next ball in order (no gap/dup)', okReconnect && second.balls.length > 0,
      second.balls.length ? `first=${second.balls[0]} after ${last}` : 'no new ball within 9s (simulator paused?)');
  }
}

// 5. Predictions: one per fan per over, window locking, leaderboard
{
  const snap = await api('/api/matches/demo');
  const target = snap.data?.nextPrediction;
  if (target && token) {
    const body = {innings: target.innings, over: target.over, bucket: '6-10'};
    const firstTry = await api('/api/matches/demo/predictions', {method: 'POST', token, body});
    if (firstTry.status === 409) {
      const snap2 = await api('/api/matches/demo');
      const t2 = snap2.data?.nextPrediction;
      if (t2) {
        const retry = await api('/api/matches/demo/predictions', {method: 'POST', token, body: {innings: t2.innings, over: t2.over, bucket: '6-10'}});
        check('POST prediction accepted in open window', retry.status === 201, `HTTP ${retry.status}`);
        if (retry.status === 201) {
          const dup = await api('/api/matches/demo/predictions', {method: 'POST', token, body: {innings: t2.innings, over: t2.over, bucket: '6-10'}});
          check('second prediction same over rejected (409)', dup.status === 409, `HTTP ${dup.status}`);
        }
      } else warn('prediction window', 'window closed between snapshot and submit (race) — retry the check');
    } else {
      check('POST prediction accepted in open window', firstTry.status === 201, `HTTP ${firstTry.status}`);
      if (firstTry.status === 201) {
        const dup = await api('/api/matches/demo/predictions', {method: 'POST', token, body});
        check('second prediction same over rejected (409)', dup.status === 409, `HTTP ${dup.status}`);
      }
    }
  } else {
    warn('prediction window', 'no open prediction window right now (between overs) — re-run to cover M4');
  }
  const lb = await api('/api/matches/demo/leaderboard');
  check('GET leaderboard', lb.status === 200 && Array.isArray(lb.data?.leaderboard), `HTTP ${lb.status}`);
}

// 6. simulate is admin-only
{
  const r = await api('/api/matches/demo/simulate', {method: 'POST', token, body: {}});
  check('fan token cannot call simulate (403)', r.status === 403, `HTTP ${r.status}`);
  if (process.env.CONTRACT_ADMIN_EMAIL && process.env.CONTRACT_ADMIN_PASSWORD) {
    const login = await api('/api/auth/login', {method: 'POST', body: {email: process.env.CONTRACT_ADMIN_EMAIL, password: process.env.CONTRACT_ADMIN_PASSWORD}});
    const adminToken = login.data?.token;
    const sim = adminToken ? await api('/api/matches/demo/simulate', {method: 'POST', token: adminToken, body: {}}) : {status: 0};
    check('admin token can call simulate', sim.status === 200, `HTTP ${sim.status}`);
  } else {
    warn('admin simulate', 'set CONTRACT_ADMIN_EMAIL/CONTRACT_ADMIN_PASSWORD to cover the admin path');
  }
}

// 7. Ask: grounded answer + refusal (needs AI configured on the API)
{
  const grounded = await api('/api/matches/demo/ask', {method: 'POST', body: {question: 'Who is the top scorer?'}});
  check('Ask answers grounded question (200 + answer)', grounded.status === 200 && typeof grounded.data?.answer === 'string' && grounded.data.answer.length > 10,
    grounded.status === 503 ? 'HTTP 503 — GEMINI_API_KEY/budget unavailable on API (M6b at risk)' : `HTTP ${grounded.status} ${grounded.data?.answer ?? ''}`.slice(0, 140));
  const refusal = await api('/api/matches/demo/ask', {method: 'POST', body: {question: 'What will the weather be tomorrow?'}});
  check('Ask refuses unsupported question without inventing', refusal.status === 200 && /stored match data/i.test(refusal.data?.answer ?? ''),
    `HTTP ${refusal.status} ${(refusal.data?.answer ?? '').slice(0, 120)}`);
}

// 8. Optional chat probes (write messages + consume rate-limit window)
if (flags.has('--chat') && token) {
  const good = await api('/api/matches/demo/chat', {method: 'POST', token, body: {text: 'Great match so far!'}});
  check('chat accepts clean message (201)', good.status === 201,
    good.status === 503 ? 'HTTP 503 — moderation unavailable (GEMINI_API_KEY on API?)' : `HTTP ${good.status}`);
  let saw429 = false;
  for (let i = 0; i < 6 && !saw429; i++) {
    const r = await api('/api/matches/demo/chat', {method: 'POST', token, body: {text: `burst ${i}`}});
    if (r.status === 429) saw429 = true;
  }
  check('chat rate limit blocks 6th message in 10s (429)', saw429);
}
if (flags.has('--abuse') && token) {
  const r = await api('/api/matches/demo/chat', {method: 'POST', token, body: {text: 'you are a fucking idiot, shut up'}});
  check('abusive chat blocked by moderation (422)', r.status === 422, `HTTP ${r.status}`);
}

console.log(`\nDone: ${failures} failure(s), ${warnings} warning(s).`);
process.exit(failures ? 1 : 0);
