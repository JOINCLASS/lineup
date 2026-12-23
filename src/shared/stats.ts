/** Stats の集計（API・Stats 画面・入力欄の推奨が共有する唯一の定義）。
 *  検証済み = 検証を実行した（metrics.verifyResult が notRun でない。古い検証は完了時に notRun になる）。Discard 済みも含む。
 *  合格 = 検証済みのうち passed（変更なし完了を除く）。分子は常に分母の部分集合なので 100% を超えない。 */
import type { Task } from './task';

export interface Money { amount: number; currency: string }

export interface StatsSummary {
  verifiedCount: number;
  passCount: number;
  /** 合格 ÷ 検証済み。検証済み 0 件なら null */
  passRate: number | null;
  /** 費用が1件も無い・通貨が混在するとき null */
  totalCost: Money | null;
  /** 費用合計 ÷ 合格件数（Discard の費用を含む）。合格 0 件・費用不明なら null */
  costPerPass: Money | null;
  /** 合格タスクだけの費用合計（合格 1 件あたりの分子を分母と同じタスクにそろえた値）。合格 0 件・費用不明は null */
  passedCost?: Money | null;
  /** 費用が取れた件の平均 */
  avgCost: Money | null;
  /** passCount のうち費用が分かるもの */
  costedPassCount: number;
}

/** 金額の丸め（全画面共通。小数4桁） */
export const roundMoney = (amount: number): number => Math.round(amount * 1e4) / 1e4;

/** 「変更なしの完了」の唯一の判定。完了（outcome: done）に数え、合格率の分母・分子からは除く（Stats の上の数字・行・合格率が共有） */
export const isNoChangeDone = (t: Pick<Task, 'metrics' | 'noChanges'>): boolean => !!t.noChanges && t.metrics?.outcome === 'done';
/** 検証済み = 検証を実行した。変更なしの完了は検証の対象外なので除く */
export const isVerified = (t: Pick<Task, 'metrics' | 'noChanges'>): boolean => !!t.metrics && t.metrics.verifyResult !== 'notRun' && !isNoChangeDone(t);
export const isPassed = (t: Pick<Task, 'metrics' | 'noChanges'>): boolean => isVerified(t) && t.metrics!.verifyResult === 'passed';

/** 検証が対象外の行（全件が変更なしの完了。調査など）。合格率は null のままで、失敗・未実行とは扱わない */
export const isVerifyExempt = (r: { count: number; noChangeCount?: number; passRate: number | null }): boolean =>
  r.passRate == null && r.count > 0 && r.noChangeCount === r.count;

/** 合格1件あたり費用 = 費用合計 ÷ 合格件数（画面・API 共通。合格 0 件・費用不明は null） */
export function costPerPassOf(total: Money | null, passCount: number): Money | null {
  return total && passCount > 0 ? { amount: roundMoney(total.amount / passCount), currency: total.currency } : null;
}

/** 「合格 1 件あたり」の補足文。分子（費用合計）に不合格・Discard の費用が入るときは含む範囲を書く */
export function costPerPassNote(s: Pick<StatsSummary, 'totalCost' | 'costPerPass' | 'passedCost'>): string {
  if (!s.costPerPass) return '';
  const mixed = !!s.totalCost && (!s.passedCost || s.totalCost.amount - s.passedCost.amount > 1e-9);
  return mixed ? '費用合計（不合格・Discard・調査の費用を含む）÷ 合格件数' : '合格タスクの費用 ÷ 合格件数';
}

/** metrics を持つタスクの集計 */
/** isApi を渡すと costPerPass の分母を API 課金の合格のみにする（費用合計は全件。FR-3）。
 *  subscription のタスクは実データでは cost が null（API 換算は別欄）なので、subscription のみの全体は費用合計・costPerPass とも null が正しい。
 *  isApi 省略時は従来どおり全合格が分母。 */
export function summarizeStats(tasks: Task[], isApi?: (t: Task) => boolean): StatsSummary {
  const items = tasks.filter((t) => t.metrics);
  const verifiedCount = items.filter(isVerified).length;
  const passedItems = items.filter(isPassed);
  const passCount = passedItems.length;
  const costs = items.flatMap((t) => (t.metrics!.cost ? [t.metrics!.cost] : []));
  const same = costs.length > 0 && costs.every((c) => c.currency === costs[0].currency);
  const sum = same ? costs.reduce((a, c) => a + c.amount, 0) : 0;
  const currency = same ? costs[0].currency : '';
  const passCosts = passedItems.flatMap((t) => (t.metrics!.cost ? [t.metrics!.cost] : []));
  const passSame = same && passCosts.length > 0;
  return {
    verifiedCount,
    passedCost: passSame ? { amount: roundMoney(passCosts.reduce((a, c) => a + c.amount, 0)), currency } : undefined,
    passCount,
    passRate: verifiedCount > 0 ? passCount / verifiedCount : null,
    totalCost: same ? { amount: roundMoney(sum), currency } : null,
    costPerPass: same ? costPerPassOf({ amount: sum, currency }, isApi ? passedItems.filter(isApi).length : passCount) : null,
    avgCost: same ? { amount: roundMoney(sum / costs.length), currency } : null,
    costedPassCount: passedItems.filter((t) => t.metrics!.cost).length,
  };
}
