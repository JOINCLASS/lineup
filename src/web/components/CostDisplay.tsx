import type { Billing } from '../../shared/task';
import { isDefaultPrice, type PriceSource } from '../../shared/defaultPricing';

/** 費用表示の唯一の部品。タスク画面・Home・Stats・下の帯が使う（由来ごとの title と注記をここで出し分ける） */
export const DEFAULT_PRICE_TITLE = '既定の単価（Settings で変えられます）';
export const EQ_REFERENCE_TITLE = 'API 換算（定額のため実際の支払いなし）';
export const SETTINGS_PRICE_HREF = '/settings/agents';

type Money = { amount: number; currency: string };
export interface CostDisplayProps {
  /** 実際の支払い。定額・単価不明では null */
  cost?: Money | null;
  /** 定額の API 換算の参考額 */
  apiEquivalent?: Money | null;
  source?: PriceSource;
  billing?: Billing;
  tokens?: { input: number; output: number } | null;
  /** 数字の補足（「途中」など） */
  sub?: string;
  /** 狭い場所用 */
  compact?: boolean;
  /** <a> の中に置くとき、入口を入れ子の <a> にしない */
  nested?: boolean;
}

export const kfmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
export const moneyText = (c: Money): string => {
  const n = (Math.round(c.amount * 100) / 100).toFixed(2);
  return c.currency === 'USD' ? `$${n}` : `${n} ${c.currency}`;
};
const tokenText = (t?: { input: number; output: number } | null) => (t ? `入力 ${kfmt(t.input)} · 出力 ${kfmt(t.output)}` : '');

export function CostDisplay({ cost, apiEquivalent, source, billing, tokens, sub, compact, nested }: CostDisplayProps) {
  const cls = `cost${compact ? ' compact' : ''}`;
  if (cost && billing !== 'subscription') {
    const note = [sub, tokenText(tokens)].filter(Boolean).join(' · ');
    return (
      <span className={cls} data-source={source}>
        <span className="cost-amount" title={isDefaultPrice(source) ? DEFAULT_PRICE_TITLE : undefined}>{moneyText(cost)}</span>
        {note && <small className="cost-note">{note}</small>}
      </span>
    );
  }
  if (billing === 'subscription' || source === 'api-reference') {
    return (
      <span className={cls} data-source="api-reference">
        <span className="cost-amount muted" title={EQ_REFERENCE_TITLE}>{apiEquivalent ? `≈${moneyText(apiEquivalent)}` : '—'}</span>
        <small className="cost-note">{['API 換算の参考額', tokenText(tokens)].filter(Boolean).join(' · ')}</small>
      </span>
    );
  }
  // 課金形態が決まっていなくても、トークンだけ取れて費用が無いときは単価が無いのと同じ扱い
  if (billing === 'unknown' || source === 'unknown' || tokens) {
    return (
      <span className={cls} data-source="unknown">
        <span className="cost-amount muted">—</span>
        <small className="cost-note">{['単価が未設定', tokenText(tokens)].filter(Boolean).join(' · ')}</small>
        {nested
          ? <button type="button" className="cost-link" onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.location.assign(SETTINGS_PRICE_HREF); }}>Settings で設定</button>
          : <a className="cost-link" href={SETTINGS_PRICE_HREF}>Settings で設定</a>}
      </span>
    );
  }
  return <span className={cls}><span className="cost-amount muted" title="費用が取れていません">—</span></span>;
}
