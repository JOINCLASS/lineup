import type { Billing, ModelPrice } from './task';

/**
 * 既定単価表（USD / 100万トークン）。公表値の取得日: 2026-12-25。
 * 変更はこの表 1 か所だけで行う。モデル名は小文字の前方一致で引く（長い接頭辞を先に）。
 */
export const DEFAULT_PRICES: ReadonlyArray<{ agentKind: string; prefix: string; price: ModelPrice }> = [
  { agentKind: 'claude', prefix: 'claude-opus', price: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25, currency: 'USD' } },
  { agentKind: 'claude', prefix: 'opus', price: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25, currency: 'USD' } },
  { agentKind: 'claude', prefix: 'claude-sonnet', price: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75, currency: 'USD' } },
  { agentKind: 'claude', prefix: 'sonnet', price: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75, currency: 'USD' } },
  { agentKind: 'claude', prefix: 'claude-haiku', price: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25, currency: 'USD' } },
  { agentKind: 'claude', prefix: 'haiku', price: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25, currency: 'USD' } },
  { agentKind: 'codex', prefix: 'gpt-5', price: { input: 1.25, output: 10, cacheRead: 0.125, currency: 'USD' } },
  { agentKind: 'gemini', prefix: 'gemini-2.5-pro', price: { input: 1.25, output: 10, cacheRead: 0.31, currency: 'USD' } },
  { agentKind: 'gemini', prefix: 'gemini-2.5-flash', price: { input: 0.3, output: 2.5, cacheRead: 0.075, currency: 'USD' } },
];

/** 費用の由来: 設定 / 既定 / API 換算参考（定額プラン）/ 不明 */
export type PriceSource = 'config' | 'default' | 'api-reference' | 'unknown';

/** 既定単価で計算した費用か（画面の title を付けるかどうか） */
export const isDefaultPrice = (s?: PriceSource): boolean => s === 'default';

export interface ResolvedPrice {
  price: ModelPrice | null;
  source: PriceSource;
}

/** workbench.config.json の models 行（既存書式） */
export interface ConfigModelEntry {
  agentKind?: string;
  model?: string;
  billing?: Billing;
  plan?: string;
  price?: ModelPrice;
}

export function defaultPriceFor(agentKind: string | undefined, model: string | undefined): ModelPrice | null {
  if (!agentKind || !model) return null;
  const m = model.toLowerCase();
  return DEFAULT_PRICES.find((e) => e.agentKind === agentKind && m.startsWith(e.prefix))?.price ?? null;
}

/** 設定の単価 → 既定単価 → 不明 の順に解決する。定額プランは単価があっても由来を「API 換算参考」にする */
export function resolveModelPrice(
  target: { agentKind?: string; model?: string },
  configEntry?: ConfigModelEntry | null,
): ResolvedPrice {
  const price = configEntry?.price ?? null;
  const fallback = price ? null : defaultPriceFor(target.agentKind, target.model);
  const found = price ?? fallback;
  if (configEntry?.billing === 'subscription') return { price: found, source: found ? 'api-reference' : 'unknown' };
  if (price) return { price, source: 'config' };
  if (fallback) return { price: fallback, source: 'default' };
  return { price: null, source: 'unknown' };
}

/** 設定の行（無ければ undefined）に、単価が無いときだけ既定単価を補う。billing の解決・費用計算の前に通す */
export function withDefaultPrice<E extends { price?: ModelPrice; billing?: Billing }>(
  entry: E | undefined | null,
  target: { agentKind?: string; model?: string },
): (E & { price?: ModelPrice }) | undefined {
  if (entry?.price) return entry;
  const p = defaultPriceFor(target.agentKind, target.model);
  if (!p) return entry ?? undefined;
  return { ...(entry ?? ({} as E)), price: p };
}
