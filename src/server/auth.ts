// トークン認証と WebSocket の Origin 確認。
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';

/**
 * 毎回ランダム生成（dev・本番とも）。WORKBENCH_TOKEN があればそれを使う。
 * WORKBENCH_DEV_NO_TOKEN=1 かつ dev のときだけトークンなし（tetsuwa の画面撮影用。Host・Origin・独自ヘッダーの確認は残る）。
 */
export function resolveToken(opts: { dev: boolean; env: Record<string, string | undefined>; store?: () => string }): string | undefined {
  if (opts.env.WORKBENCH_TOKEN) return opts.env.WORKBENCH_TOKEN;
  if (opts.dev && opts.env.WORKBENCH_DEV_NO_TOKEN === '1') return undefined;
  return opts.store ? opts.store() : randomBytes(24).toString('hex');
}

/** 状態を変える API が要求する独自ヘッダー（単純なフォーム送信では付けられない）。 */
export const WORKBENCH_HEADER = 'x-workbench';
export const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Host が 127.0.0.1:<port> か localhost:<port> のときだけ許可（DNS リバインディング対策）。port が分かればそれと一致も要求する。 */
export function hostAllowed(headers: IncomingHttpHeaders, port?: number): boolean {
  const m = /^(?:127\.0\.0\.1|localhost):(\d{1,5})$/.exec(headers.host ?? '');
  if (!m) return false;
  return port === undefined || Number(m[1]) === port;
}

export function workbenchHeaderValid(headers: IncomingHttpHeaders): boolean {
  return headers[WORKBENCH_HEADER] === '1';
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
