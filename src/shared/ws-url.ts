/** 端末 WebSocket URL とトークン付き URL の共通生成（web / electron / server で共有）。 */

function serialize(u: URL, token?: string): string {
  if (token) u.searchParams.set('token', token);
  // URLSearchParams は空白を + にするため、%20 に揃える
  return u.toString().replace(/\+/g, '%20');
}

/** base（既存のクエリを含んでよい）に token を searchParams で付ける。 */
export function withToken(base: string, token?: string): string {
  return serialize(new URL(base), token);
}

/** http→ws、https→wss に変換した端末の WebSocket URL。path に既存のクエリがあってもよい。 */
export function wsUrl(loc: { protocol: string; host: string }, path: string, token?: string): string {
  const scheme = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return serialize(new URL(path, scheme + '//' + loc.host), token);
}
