// トークン認証と WebSocket の Origin 確認。
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

/** 本番(npm start)は毎回ランダム生成。dev は WORKBENCH_TOKEN があるときだけ必須。 */
export function resolveToken(opts: { dev: boolean; env: Record<string, string | undefined> }): string | undefined {
  if (opts.dev) return opts.env.WORKBENCH_TOKEN || undefined;
  return randomBytes(24).toString('hex');
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** クエリ ?token= / Authorization: Bearer / Cookie wb_token のいずれかで検証する。 */
export function tokenValid(expected: string | undefined, headers: IncomingHttpHeaders, url: string): boolean {
  if (!expected) return true;
  const candidates: string[] = [];
  const q = new URL(url, 'http://localhost').searchParams.get('token');
  if (q) candidates.push(q);
  const auth = headers.authorization;
  if (auth?.startsWith('Bearer ')) candidates.push(auth.slice(7));
  for (const part of (headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'wb_token') candidates.push(decodeURIComponent(v.join('=')));
  }
  return candidates.some((c) => same(c, expected));
}

/** Origin が無い（CLI 等）か、ループバックで Host と同じホスト:ポートなら許可する。 */
export function originAllowed(headers: IncomingHttpHeaders): boolean {
  const origin = headers.origin;
  if (!origin) return true;
  try {
    const o = new URL(origin);
    return ['127.0.0.1', 'localhost', '[::1]'].includes(o.hostname) && o.host === headers.host;
  } catch {
    return false;
  }
}
