// REST remains same-origin (Vercel rewrite); WebSockets connect directly to the hub.
export function matchWebSocketUrl({origin, location, matchId, since}) {
  const url = new URL(origin || location.origin || `${location.protocol}//${location.host}`);
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw Error('Invalid WebSocket origin');
  url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
  if (location.protocol === 'https:' && url.protocol !== 'wss:') throw Error('HTTPS requires a secure WebSocket');
  url.pathname = '/ws';
  url.search = new URLSearchParams({matchId, since: String(since)}).toString();
  return url.href;
}
