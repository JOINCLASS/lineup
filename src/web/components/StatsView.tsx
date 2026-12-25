import { useEffect, useRef, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { AGENT_NAMES, prettyAgentName } from '../../shared/agentNames';
import { elapsedText, shortModel } from '../../shared/format';
import { costPerPassNote, costPerPassOf, isVerifyExempt, type StatsSummary } from '../../shared/stats';
import { EQ_TITLE } from '../taskListState';
import { Select } from './Select';
import { CostDisplay } from './CostDisplay';
import { filterRows, pct, type RecommendResult, type StatsRow } from '../statsViewState';

type Api = ReturnType<typeof createApi>;
/** result が null は取得に失敗（entry が無いのは取得中） */
export type KindRecommend = { kind: string; result: RecommendResult | null };

/** 未知の Agent 種別の表示名（設定の label）。既知の種別は対応表の名前を使う。描画のたびに StatsView が差し替える */
let kindLabels: Record<string, string> = {};
const agentName = (k: string): string => (Object.prototype.hasOwnProperty.call(AGENT_NAMES, k) ? AGENT_NAMES[k] : kindLabels[k] ?? prettyAgentName(k));
const modelName = shortModel;
/** 期間の選択肢（日数。null は全期間） */
export const PERIODS: Array<{ days: number | null; label: string }> = [{ days: 7, label: '7日' }, { days: 30, label: '30日' }, { days: 90, label: '90日' }, { days: null, label: 'すべて' }];
/** 定額の表の見出し（短く。説明は title と表の下の注記に置く）。e2e も参照する */
export const SUB_HEADS = {
  section: '定額の推奨',
  lead: '重み付きトークンと合格率で比べます',
  tokens: 'トークン/合格',
  tokensTitle: '合格1件あたりの重み付きトークン。cache_read は 0.1 倍で数えます',
  work: '作業時間/合格',
  workTitle: '合格1件あたりの作業時間（Agent が動いていた時間）',
  limits: '上限停止',
  limitsTitle: '利用上限（rate limit）で停止した回数',
  note: 'トークン/合格 = 合格1件あたりの重み付きトークン（cache_read は 0.1 倍）。作業時間/合格 = 合格1件あたりの Agent の作業時間。上限停止 = 利用上限で停止した回数。',
  weightedNote: '重み付き · cache_read は 0.1 倍',
  noteEq:'API 換算は参考値で、費用の合計には含めません。',
} as const;
const DEFAULT_DAYS = 30;
/** 縦軸の上端（100% の点が枠に貼りつかない） */
const Y_MAX = 1.04;
const usd = (v: number | null) => (v == null ? '—' : `$${(Math.round((v + Number.EPSILON) * 100) / 100).toFixed(2)}`);
type Overall = Pick<StatsSummary, 'passRate' | 'costPerPass' | 'totalCost' | 'passedCost'> | null | undefined;
/** 目盛りが 4〜6 本（0 を含む）になる刻み（1・2・5 の倍数）と上端 */
export function niceAxis(max: number): { step: number; top: number; n: number } {
  const m = Math.max(max, 1e-6);
  for (let e = -6; e <= 9; e++) {
    for (const k of [1, 2, 5]) {
      const step = k * 10 ** e;
      const n = Math.ceil(m / step - 1e-9) + 1;
      if (n <= 6) return { step, top: (n - 1) * step, n };
    }
  }
  return { step: m, top: m, n: 2 };
}
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const isBest = (r: StatsRow, best?: RecommendResult['recommendation']) => !!best && best.agentKind === r.agentKind && best.model === r.model;

function AgentModel({ r }: { r: StatsRow }) {
  return <span className="agent"><b>{agentName(r.agentKind)}</b><span className="secondary">· {modelName(r.model)}</span></span>;
}

/** 上の数字5つ。費用合計・合格率・合格1件あたりは shared の summarizeStats の値（API の overall）をそのまま使う。
 *  変更なしの完了は「完了」に数える（失敗・Discard にしない） */
function summary(rows: StatsRow[], all: StatsRow[], overall: Overall, allOverall: Overall) {
  const n = sum(rows, (r) => r.count);
  const done = Math.round(sum(rows, (r) => r.count * r.completionRate));
  return {
    n,
    allN: sum(all, (r) => r.count),
    failed: sum(rows, (r) => r.failedCount ?? 0),
    done,
    discard: n - done,
    completion: n ? done / n : null,
    pass: overall?.passRate ?? null,
    cost: overall?.totalCost?.amount ?? null,
    allCost: allOverall?.totalCost?.amount ?? null,
    perPass: overall?.costPerPass?.amount ?? null,
    perPassNote: overall ? costPerPassNote(overall) : '',
  };
}

/** 合格 1 件あたりの値を合格件数で重みづけて合算する。値のある行が無ければ null */
function perPassMean(g: StatsRow[], f: (r: StatsRow) => number | null | undefined): number | null {
  const xs = g.filter((r) => f(r) != null && (r.passCount ?? 0) > 0);
  const n = sum(xs, (r) => r.passCount ?? 0);
  return n ? sum(xs, (r) => (r.passCount ?? 0) * f(r)!) / n : null;
}
type Money = { amount: number; currency: string };
/** 金額を足す。null が混ざる・通貨が違うときは、取れた分だけを同じ通貨で足す（全部 null なら null） */
function sumMoney(xs: Array<Money | null>): Money | null {
  const ys = xs.filter((x): x is Money => !!x);
  if (!ys.length || ys.some((y) => y.currency !== ys[0].currency)) return null;
  return { amount: sum(ys, (y) => y.amount), currency: ys[0].currency };
}
const num0 = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
/** 「トークン/合格」「作業時間/合格」「上限停止」。推奨の表と組み合わせの表で同じ関数から出す（値が無いときだけ「—」） */
function passMetrics(r: StatsRow | undefined) {
  return {
    tokens: num0(r?.weightedTokensPerPass),
    work: r?.workMsPerPass == null ? '—' : elapsedText(r.workMsPerPass),
    limits: `${r?.limitHits ?? 0}回`,
  };
}
function PassMetricCells({ r }: { r: StatsRow | undefined }) {
  const m = passMetrics(r);
  return <><td className="r">{m.tokens}</td><td className="r">{m.work}</td><td className="r">{m.limits}</td></>;
}

/** 種類をまたいで同じ Agent · モデルの行を 1 行にする（件数で重みづけ。local の表記は統一） */
export function mergeByModel(rows: StatsRow[]): StatsRow[] {
  const groups = new Map<string, StatsRow[]>();
  for (const r of rows) {
    const key = `${r.agentKind}|${modelName(r.model)}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const wavg = (g: StatsRow[], f: (r: StatsRow) => number | null) => {
    const xs = g.filter((r) => f(r) != null);
    const n = sum(xs, (r) => r.count);
    return n ? sum(xs, (r) => r.count * f(r)!) / n : null;
  };
  return [...groups.values()].map((g) => {
    if (g.length === 1) return { ...g[0], kind: '', model: modelName(g[0].model) === 'local' ? 'local' : g[0].model };
    // 合格率・合格1件あたりは各行の件数を足して割る（率の平均にしない）
    const counted = g.every((r) => r.verifiedCount != null && r.passCount != null);
    const verified = sum(g, (r) => r.verifiedCount ?? 0);
    const passed = sum(g, (r) => r.passCount ?? 0);
    const money = g.every((r) => r.totalCost && r.totalCost.currency === g[0].totalCost?.currency);
    const total = money ? { amount: sum(g, (r) => r.totalCost!.amount), currency: g[0].totalCost!.currency } : null;
    const cur = g.find((r) => r.avgCost)?.avgCost?.currency;
    const costs = g.filter((r) => r.avgCost && r.avgCost.currency === cur);
    const cn = sum(costs, (r) => r.count);
    return {
      ...g[0],
      kind: '',
      model: modelName(g[0].model) === 'local' ? 'local' : g[0].model,
      count: sum(g, (r) => r.count),
      completionRate: wavg(g, (r) => r.completionRate) ?? 0,
      passRate: counted ? (verified > 0 ? passed / verified : null) : wavg(g, (r) => r.passRate),
      verifiedCount: counted ? verified : undefined,
      passCount: counted ? passed : undefined,
      totalCost: total,
      noChangeCount: sum(g, (r) => r.noChangeCount ?? 0),
      failedCount: sum(g, (r) => r.failedCount ?? 0),
      avgDurationMs: wavg(g, (r) => r.avgDurationMs),
      avgExtraPrompts: wavg(g, (r) => r.avgExtraPrompts),
      avgTokens: null,
      avgCost: cn && cur && costs.length === g.filter((r) => r.avgCost).length ? { amount: sum(costs, (r) => r.count * r.avgCost!.amount) / cn, currency: cur } : null,
      insufficient: g.every((r) => r.insufficient),
      // 定額の指標: 合格件数で重みづけて合算（同じ Agent · モデルなので billing は共通）
      weightedTokensPerPass: perPassMean(g, (r) => r.weightedTokensPerPass),
      workMsPerPass: perPassMean(g, (r) => r.workMsPerPass),
      limitHits: sum(g, (r) => r.limitHits ?? 0),
      apiEquivalentCost: sumMoney(g.map((r) => r.apiEquivalentCost ?? null)),
    };
  });
}

type Cand =[number, number, 'start' | 'end'];
/** 図の横軸: 費用（API）か 1件あたりの重み付きトークン（定額） */
type XMode = 'cost' | 'tokens';
/** 点の右 → 左 → 上 → 下の順（r7 N102）。左は文字の右端を点に寄せる */
const CANDS: Cand[] = [[10, 4, 'start'], [-10, 4, 'end'], [10, -8, 'start'], [-10, -8, 'end'], [10, 16, 'start'], [-10, 16, 'end']];

/** 費用（横）と合格率（縦）の散布図。点に「Agent · モデル n件」、推奨は色で区別 */
function Scatter({ rows, best, minCount, minPassRate, xMode = 'cost' }: { rows: StatsRow[]; best?: RecommendResult['recommendation']; minCount: number; minPassRate: number; xMode?: XMode }) {
  // 横軸の値: 費用（API）か 1件あたりの重み付きトークン（定額）
  const xOf = (r: StatsRow): number | null => (xMode === 'tokens' ? r.weightedTokensPerPass ?? null : r.avgCost?.amount ?? null);
  const pts = rows.filter((r) => xOf(r) != null && r.passRate != null);
  const skipped = rows.filter((r) => xOf(r) == null || r.passRate == null);
  // 図の幅は箱の幅に合わせる（viewBox の幅 = 画面の px にして、文字・点の大きさを変えずに広げる）
  const svgRef = useRef<SVGSVGElement>(null);
  const [boxW, setBoxW] = useState(560);
  const hasPts = pts.length > 0;
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => { const w = Math.round(el.getBoundingClientRect().width); if (w > 0) setBoxW(Math.max(560, w)); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasPts]);
  const W = boxW, H = 276, L = 40, R = 24, T = 28, B = 44;
  const axis = niceAxis(Math.max(0, ...pts.map((r) => xOf(r)!)));
  const xMax = axis.top;
  const dec = Math.max(2, Math.ceil(-Math.log10(axis.step) - 1e-9));
  const xTick = (v: number) => (xMode === 'tokens' ? Math.round(v).toLocaleString('en-US') : `$${v.toFixed(dec)}`);
  const yMin = pts.some((r) => r.passRate! < 0.5) ? 0 : 0.5;
  const sx = (v: number) => L + (v / xMax) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - yMin) / (Y_MAX - yMin)) * (H - T - B);
  const yTicks: number[] = [];
  for (let v = yMin; v <= 1 + 1e-9; v += 0.1) yTicks.push(v);
  const xTicks: number[] = [];
  for (let i = 0; i < axis.n; i++) xTicks.push(i * axis.step);
  // 名前は候補の方向から、すでに置いた名前と重ならないものを選ぶ
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  // 同じ座標の点は 1 つにまとめ、名前を「Agent · モデル, モデル」と並べる
  // 円（半径 5）が重なる近さの点も 1 つにまとめる
  const groups: StatsRow[][] = [];
  for (const r of pts) {
    const x = sx(xOf(r)!), y = sy(r.passRate!);
    const hit = groups.find((g) => Math.hypot(sx(xOf(g[0])!) - x, sy(g[0].passRate!) - y) < 12);
    if (hit) hit.push(r); else groups.push([r]);
  }
  const merged = groups.map((g) => {
    // 1 点なら「Agent · モデル」＋件数。同座標のまとめ名は「モデル n件 · モデル n件」（同じモデルは件数を足す）
    if (g.length === 1) return { r: g[0], name: `${agentName(g[0].agentKind)} · ${modelName(g[0].model)}`, extra: [] as string[], tail: `${g[0].count}件`, insufficient: !!g[0].insufficient, b: isBest(g[0], best) };
    // Agent 名を残す: 「Agent · モデル n件」を 1 行ずつ縦に並べる（同じ Agent · モデルは件数を足す）
    const byKey = new Map<string, number>();
    for (const r of g) {
      const k = `${agentName(r.agentKind)} · ${modelName(r.model)}`;
      byKey.set(k, (byKey.get(k) ?? 0) + r.count);
    }
    const lines = [...byKey].map(([k, n]) => `${k} ${n}件`);
    return { r: g[0], name: lines[0], extra: lines.slice(1), tail: '', insufficient: g.every((x) => x.insufficient), b: g.some((x) => isBest(x, best)) };
  });
  // 全ての点の位置。他の点の円に名前の枠がかぶらないようにする
  const dots = merged.map(({ r }) => ({ x: sx(xOf(r)!), y: sy(r.passRate!) }));
  const labelled = merged.map(({ r, name, extra, tail, insufficient, b }, i) => {
    // 全角文字は半角の約2倍の幅で数える（名前の矩形が重ならないように）。まとめた名前は 1 行ずつ縦に並べる
    const widthOf = (s: string) => 6 + [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 13 : 7), 0);
    const w = Math.max(widthOf(`${name}${tail ? ` ${tail}` : ''}${b ? ' · 推奨' : ''}`), ...extra.map(widthOf));
    const extraH = extra.length * 14;
    const px = dots[i].x, py = dots[i].y;
    // 自分の点より、ほかの点の方が名前に近くならない（名前と点の対応が分かるように）
    const farFromOwn = (q: { x0: number; x1: number; y0: number; y1: number }) => {
      const dist = (d: { x: number; y: number }) => Math.hypot(Math.max(q.x0 - d.x, 0, d.x - q.x1), Math.max(q.y0 - d.y, 0, d.y - q.y1));
      return dots.some((d, j) => j !== i && dist(d) < dist({ x: px, y: py }));
    };
    // 基準の合格率の線（ラベルが横切らない）
    const ly = minPassRate >= yMin ? sy(minPassRate) : null;
    const hitBox = (q: { x0: number; x1: number; y0: number; y1: number }, gap = 7, nearestOwn = true) =>
      q.x0 < L || q.x1 > W || q.y0 < T || q.y1 > H - B
      || (ly !== null && q.y0 - 1 < ly && ly < q.y1 + 1)
      || (nearestOwn && farFromOwn(q))
      || placed.some((p) => q.x0 < p.x1 + 3 && p.x0 < q.x1 + 3 && q.y0 < p.y1 + 4 && p.y0 < q.y1 + 4)
      // 自分の点も含むすべての点の箱と交差させない（自分の点に触れると、名前が点に重なって見える）
      || dots.some((d) => q.x0 < d.x + gap && d.x - gap < q.x1 && q.y0 < d.y + gap && d.y - gap < q.y1);
    const box = ([dx, dy, a]: Cand) => {
      const x0 = a === 'start' ? px + dx : px + dx - w;
      return { x0, x1: x0 + w, y0: py + dy - 11, y1: py + dy + 3 + extraH };
    };
    // 点の右か左に置く。ふさがっていたら最も近い空きへ出して引き出し線でつなぐ
    let pick = CANDS.find((c) => !hitBox(box(c)));
    let leader: { x: number; y: number } | null = null;
    if (!pick) {
      // ほかの点から離れた空きを優先し（18px）、無ければ 7px まで詰める。点の左側は文字の右端を点側に揃える
      // 最後の手段は「自分の点が一番近い」を諦める（重なり・基準線・ほかの円との交差は常に避ける）
      for (const [gap, nearestOwn] of [[18, true], [7, true], [7, false]] as const) {
        let bestD = Infinity;
        for (let y = T + 11; y <= H - B - 3; y += 6) {
          for (let x0 = L; x0 + w <= W; x0 += 6) {
            const q = { x0, x1: x0 + w, y0: y - 11, y1: y + 3 + extraH };
            if (q.x0 <= px && px <= q.x1) continue;
            if (hitBox(q, gap, nearestOwn)) continue;
            const d = Math.hypot(Math.max(q.x0 - px, 0, px - q.x1), Math.max(q.y0 - py, 0, py - q.y1));
            if (d < bestD) {
              bestD = d;
              const right = x0 > px;
              pick = right ? [x0 - px, y - py, 'start'] : [x0 + w - px, y - py, 'end'];
              leader = { x: right ? x0 - 3 : x0 + w + 3, y: y - 4 };
            }
          }
        }
        if (pick) break;
      }
    }
    pick ??= CANDS[0];
    placed.push(box(pick));
    return { r, name, extra, tail, insufficient, b, px, py, pick, leader };
  });
  const cur = pts[0]?.avgCost?.currency ?? 'USD';
  const skippedNotes = ([
    [xMode === 'tokens' ? 'トークンが取れないため' : '費用が取れないため', skipped.filter((r) => xOf(r) == null)],
    ['検証が未実行のため', skipped.filter((r) => xOf(r) != null && r.passRate == null && !isVerifyExempt(r))],
    ['検証が対象外のため', skipped.filter((r) => xOf(r) != null && isVerifyExempt(r))],
  ] as const).map(([why, xs]) => xs.length > 0 && (
    <div className="chart-legend" key={why}>
      <span>{why}図に出せない: {xs.map((r) => `${agentName(r.agentKind)} · ${modelName(r.model)}（${r.count} 件）`).join('、')}</span>
    </div>
  ));
  // 点が 1 つも無いときは軸も凡例も描かない（目盛りだけの空の枠になる）。注記だけを出す
  if (pts.length === 0) {
    return (
      <div className="chart">
        <p className="chart-one">図に出せる点がありません。費用と検証の結果がそろった Agent · モデルが出てくると、ここに表示します。</p>
        {skippedNotes}
      </div>
    );
  }
  return (
    <div className="chart">
      <svg ref={svgRef} className="scatter" style={{ height: H }} data-ymax={Y_MAX} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMinYMid meet" role="img" aria-label="Agent · モデルごとの平均費用と検証合格率">
        {yTicks.map((v) => (
          <g key={`y${v}`}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} style={{ stroke: 'var(--bg-active)' }} /><text className="axis" x={L - 8} y={sy(v) + 4} textAnchor="end">{Math.round(v * 100)}%</text></g>
        ))}
        {xTicks.map((v) => (
          <g key={`x${v}`}><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} style={{ stroke: 'var(--bg-hover)' }} /><text className="axis" x={sx(v)} y={H - B + 22} textAnchor="middle">{xTick(v)}</text></g>
        ))}
        <text className="axis-title" x={(L + W - R) / 2} y={H - 6} textAnchor="middle">{xMode === 'tokens' ? '1件あたりの重み付きトークン' : `1件あたりの平均費用（${cur}）`}</text>
        <text className="axis-title" x={L} y={T - 14} textAnchor="start">合格率</text>
        {minPassRate >= yMin && <line x1={L} x2={W - R} y1={sy(minPassRate)} y2={sy(minPassRate)} style={{ stroke: 'var(--border-strong)' }} strokeDasharray="4 4" />}
        {labelled.map(({ r, name, extra, tail, insufficient, b, px, py, pick, leader }) => {
          const col = b ? 'var(--accent-text)' : 'var(--text-secondary)';
          return (
            <g key={`${r.kind}|${r.agentKind}|${r.model}`}>
              {leader && <line className="leader" x1={px} y1={py} x2={leader.x} y2={leader.y} style={{ stroke: 'var(--border-strong)' }} strokeWidth={1} />}
              <circle cx={px} cy={py} r={5} style={{ fill: insufficient ? 'var(--bg-canvas)' : col, stroke: col }} strokeWidth={1.5} />
              <text x={px + pick[0]} y={py + pick[1]} textAnchor={pick[2]} className={b ? 'lbl-rec' : ''}>
                {tail ? <>{`${name} `}<tspan className="axis">{tail}{b ? ' · 推奨' : ''}</tspan></> : <>{name}{b && extra.length === 0 && <tspan className="axis"> · 推奨</tspan>}</>}
                {extra.map((line, k) => <tspan key={line} x={px + pick[0]} dy={14}>{line}{b && k === extra.length - 1 && <tspan className="axis"> · 推奨</tspan>}</tspan>)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        <span><i className="rec" />推奨</span><span><i className="fill" />{minCount} 件以上</span><span><i />{minCount} 件未満（実績不足）</span><span><i className="dash" />基準の合格率 {Math.round(minPassRate * 100)}%</span>
      </div>
      {skippedNotes}
    </div>
  );
}

export function StatsView({ rows: rawRows, kinds, kind, onKind, recommends = [], subscriptionRecommends = [], overall, allOverall, minCount = 3, minPassRate = 0.8, period = null, onPeriod, loading = false, agentLabels }: { agentLabels?: Record<string, string>; rows: StatsRow[]; kinds: string[]; kind: string; onKind: (k: string) => void; recommends?: KindRecommend[]; subscriptionRecommends?: KindRecommend[]; overall?: Overall; allOverall?: Overall; minCount?: number; minPassRate?: number; period?: number | null; onPeriod?: (days: number | null) => void; loading?: boolean }) {
  const [xChoice, setXChoice] = useState<XMode>('cost');
  kindLabels = agentLabels ?? {};
  // 単価が無い（unknown）モデルは費用に入れない: 費用の値を外す（図・合計・表がそろって除く）
  const rows = rawRows.map((r) => (r.billing === 'unknown' ? { ...r, avgCost: null, totalCost: null, apiEquivalentCost: null } : r));
  const empty = rows.length === 0;
  const picked = filterRows(rows, kind);
  const s0 = summary(picked, rows, overall, allOverall ?? (kind ? undefined : overall));
  // 定額の Agent があるとき、費用の合計は API の Agent の費用だけ（定額・API 換算は混ぜない）
  const apiOnly = (xs: StatsRow[]) => xs.filter((r) => r.billing !== 'subscription' && r.billing !== 'unknown');
  const apiCostOf = (xs: StatsRow[]) => sumMoney(apiOnly(xs).map((r) => r.totalCost ?? null))?.amount ?? 0;
  const apiPass = sum(apiOnly(picked), (r) => r.passCount ?? 0);
  const s = rows.some((r) => r.billing === 'subscription' || r.billing === 'unknown')
    ? { ...s0, cost: apiCostOf(picked), allCost: apiCostOf(rows), perPass: apiPass > 0 ? apiCostOf(picked) / apiPass : null }
    : s0;
  const periodLabel = period == null ? '' : `過去 ${period} 日の`;
  // 「すべて」は同じ Agent · モデルを 1 行にまとめる
  const mine = kind ? picked : mergeByModel(picked);
  // undefined: 取得中 / null: 取得失敗 / それ以外: API の推奨そのもの
  // 図の横軸と「種類ごとの推奨」の値: 定額のみ＝トークン、API のみ＝費用、混在＝切り替え（初期値は費用）
  const mineSub = mine.filter((r) => r.billing === 'subscription');
  const allSub = mine.length > 0 && mineSub.length === mine.length;
  const mixedBilling = mineSub.length > 0 && !allSub;
  const xMode: XMode = allSub ? 'tokens' : mixedBilling ? xChoice : 'cost';
  const recHead = xMode === 'tokens' ? 'トークン' : '平均費用';
  const recHeadTitle = xMode === 'tokens' ? SUB_HEADS.tokensTitle : undefined;
  const recSource = xMode === 'tokens' ? subscriptionRecommends : recommends;
  const recOf = (k: string): RecommendResult | null | undefined => recSource.find((x) => x.kind === k)?.result;
  // 定額の合計（参考）: API 換算の合計と、合格 1 件あたりの重み付きトークン。費用の合計には入れない
  const eqTotal = sumMoney(picked.filter((r) => r.billing === 'subscription').map((r) => r.apiEquivalentCost ?? null))?.amount ?? null;
  const tokRows = picked.filter((r) => r.billing === 'subscription' && r.weightedTokensPerPass != null && (r.passCount ?? 0) > 0);
  const tokPass = sum(tokRows, (r) => r.passCount ?? 0);
  const tokensPerPass = tokPass > 0 ? sum(tokRows, (r) => r.weightedTokensPerPass! * (r.passCount ?? 0)) / tokPass : null;
  // 単価が無く API 換算が出せないときは、この欄を出さない
  const eqMetric = eqTotal == null ? null : (
    <div className="metric" title={EQ_TITLE}><div className="k">API 換算の合計（参考）</div><div className="v">{eqTotal == null ? '—' : `≈${usd(eqTotal)}`}</div><div className="sub">定額の利用分 · 費用に含めない</div></div>
  );
  const best = kind ? recOf(kind)?.recommendation ?? undefined : undefined;
  const kindN = (k: string) => sum(filterRows(rows, k), (r) => r.count);
  const sorted = [...mine].sort((a, b) => Number(isBest(b, best)) - Number(isBest(a, best)) || b.count - a.count);
  const title = kind || 'すべて';
  const hasSub = mine.some((r) => r.billing === 'subscription');
  const hasEq = mine.some((r) => r.billing === 'subscription' && r.apiEquivalentCost);
  const apiTotal = sumMoney(apiOnly(mine).map((r) => r.totalCost ?? null))?.amount ?? null;
  return (
    <>
      <header className="page-head">
        <h1 className="page-title">Stats</h1>
        {!empty && (
          <div className="segmented kind-chips" role="radiogroup" aria-label="種類">
            {['', ...kinds.filter((k) => kindN(k) > 0 || k === kind)].map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={k === kind} onClick={() => onKind(k)}>
                {k || 'すべて'} <span className="n num">{kindN(k)}</span>
              </button>
            ))}
          </div>
        )}
        {(!empty || period != null) && onPeriod && (
          <div className="period-select">
            <Select small label="期間" value={String(period ?? 'all')} options={PERIODS.map((p) => ({ value: String(p.days ?? 'all'), label: p.label }))} onChange={(v) => onPeriod(v === 'all' ? null : Number(v))} />
          </div>
        )}
      </header>
      <div className="page-body">
        <div className="stats-wrap">
          {loading ? (
            <div className="stats-skeleton" aria-busy="true" aria-label="読み込み中">
              <div className="sk-cards">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="skeleton skeleton-block" />)}</div>
              <span className="skeleton skeleton-block sk-chart" />
              {[0, 1, 2, 3].map((i) => <span key={i} className="skeleton skeleton-block sk-row" />)}
            </div>
          ) : empty ? (
            period != null ? (
              <div className="empty-guide">
                <h2 className="empty-title">{`${periodLabel}実績はありません`}</h2>
                {onPeriod && <button type="button" className="link" onClick={() => onPeriod(null)}>期間を「すべて」にする</button>}
              </div>
            ) : (
              <div className="empty-guide">
                <h2 className="empty-title">まだ実績がありません</h2>
                <p className="empty">タスクを完了か Discard すると、ここで Agent · モデルを比べられます。</p>
              </div>
            )
          ) : picked.length === 0 ? (
            <div className="empty-guide">
              <h2 className="empty-title">{`${periodLabel}${/^[\x00-\x7f]*$/.test(kind) ? 'この種類' : kind}の実績はありません`}</h2>
              {onPeriod && period != null && <button type="button" className="link" onClick={() => onPeriod(null)}>期間を「すべて」にする</button>}
            </div>
          ) : (
          <>
          <div className={`summary${!allSub && eqMetric ? ' six' : ''}`} style={allSub && !eqMetric ? { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' } : undefined} aria-label={`${title}の数字`}>
            <div className="metric"><div className="k">タスク</div><div className="v">{s.n}<small>件</small></div><div className="sub">全体 {s.allN} 件{s.failed > 0 && ` · 落ちた ${s.failed} 件`}</div></div>
            <div className="metric"><div className="k">完了率</div><div className="v">{pct(s.completion)}</div><div className="sub">完了 {s.done} · Discard {s.discard}</div></div>
            <div className="metric"><div className="k">検証合格率</div><div className="v">{pct(s.pass)}</div><div className="sub" /></div>
            {allSub ? (
              <>
                {eqMetric}
                <div className="metric"><div className="k">合格1件あたりのトークン</div><div className="v">{num0(tokensPerPass)}</div><div className="sub">{SUB_HEADS.weightedNote}</div></div>
              </>
            ) : (
              <>
                <div className="metric"><div className="k">費用の合計</div><div className="v">{usd(s.cost)}</div><div className="sub">全体 {usd(s.allCost)}</div></div>
                <div className="metric"><div className="k">合格1件あたりの費用</div><div className="v">{usd(s.perPass)}</div><div className="sub">{s.perPassNote || '費用合計 ÷ 合格件数'}</div></div>
                {eqMetric}
              </>
            )}
          </div>
              <div className={hasSub ? 'split wide-rec' : 'split'}>
                <section>
                  <h2 className="sec-h">{xMode === 'tokens' ? 'トークンと合格率' : '費用と合格率'}<span className="sub">{title} · Agent · モデルごと</span></h2>
                  {mixedBilling && (
                    <div className="segmented x-switch" role="radiogroup" aria-label="横軸">
                      <button type="button" className="chip" aria-pressed={xMode === 'cost'} onClick={() => setXChoice('cost')}>費用</button>
                      <button type="button" className="chip" aria-pressed={xMode === 'tokens'} onClick={() => setXChoice('tokens')}>トークン</button>
                    </div>
                  )}
                  {mine.length === 1 ? (
                    <p className="chart-one">{`${agentName(mine[0].agentKind)} · ${modelName(mine[0].model)} だけの実績です（${mine[0].count}件）。比べる組み合わせがないので図は出しません。`}</p>
                  ) : (
                    <Scatter rows={mine} best={best} minCount={minCount} minPassRate={minPassRate} xMode={xMode} />
                  )}
                </section>
                <section>
                  <h2 className="sec-h">種類ごとの推奨<span className="sub">New task の初期値と同じ決め方</span></h2>
                  <div className="tbl-wrap">
                    <table className={hasSub ? 'table rec-table sub-rec-table' : 'table rec-table'}>
                      <thead><tr>
                        <th>種類</th><th>推奨</th>
                        {!allSub && <th className="r">{recHead}</th>}
                        {hasSub && <><th className="r" title={SUB_HEADS.tokensTitle}>{SUB_HEADS.tokens}</th><th className="r" title={SUB_HEADS.workTitle}>{SUB_HEADS.work}</th><th className="r" title={SUB_HEADS.limitsTitle}>{SUB_HEADS.limits}</th></>}
                      </tr></thead>
                      <tbody>
                        {kinds.map((k) => {
                          const res = recOf(k);
                          const b = res?.recommendation;
                          const on = k === kind ? 'rec' : undefined;
                          if (!b) {
                            const why = res === undefined ? '読み込み中…' : res === null ? '推奨を取得できませんでした' : `推奨なし · ${res.reason}`;
                            return <tr key={k} className={on}><td className="kind-cell" title={k}>{k}</td><td colSpan={1 + (allSub ? 0 : 1) + (hasSub ? 3 : 0)} className="why">{why}</td></tr>;
                          }
                          const hit = rows.find((r) => r.kind === k && r.agentKind === b.agentKind && r.model === b.model);
                          return (
                            <tr key={k} className={on}>
                              <td className="kind-cell" title={k}>{k}</td>
                              <td><span className="agent"><b>{agentName(b.agentKind)}</b><span className="secondary">· {modelName(b.model)}</span></span></td>
                              {!allSub && <td className="r">{usd(b.avgCost?.amount ?? null)}</td>}
                              {hasSub && <PassMetricCells r={hit} />}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
              {hasSub && (
                    <p className="sec-note">{SUB_HEADS.note}{hasEq ? SUB_HEADS.noteEq : ''}</p>
              )}
              <section>
                <h2 className="sec-h">{title}の組み合わせ<span className="sub">完了または Discard したタスクを数えます。時間は Agent が動いていた時間</span></h2>
                <div className="tbl-wrap">
                  <table className={hasSub ? 'table table-compact' : 'table'}>
                    <thead><tr>
                      <th>Agent · モデル</th><th className="r">件数</th><th className="r">完了率</th><th className="r">検証合格率</th><th className="r">平均時間</th><th className="r">追加の指示</th>
                      {hasSub && <><th className="r" title={SUB_HEADS.tokensTitle}>{SUB_HEADS.tokens}</th><th className="r" title={SUB_HEADS.workTitle}>{SUB_HEADS.work}</th><th className="r" title={SUB_HEADS.limitsTitle}>{SUB_HEADS.limits}</th></>}
                      <th className="r">{hasSub ? '費用' : '平均費用'}</th><th className="r">合格1件あたり</th>
                      {hasEq && <th className="r api-eq-h" title="定額の利用分を API の単価に換算した参考値。費用の合計には含めません">API 換算</th>}
                    </tr></thead>
                    <tbody>
                      {sorted.map((r) => {
                        const perPass = costPerPassOf(r.totalCost ?? null, r.passCount ?? 0);
                        const subscription = r.billing === 'subscription';
                        return (
                          <tr key={`${r.kind}|${r.agentKind}|${r.model}`} className={r.insufficient ? 'thin' : undefined}>
                            <td>
                              <span className="agent"><AgentModel r={r} />
                                {isBest(r, best) && <span className="badge accent">推奨</span>}
                                {r.insufficient && <span className="badge warn">実績不足</span>}
                                {r.billing === 'unknown' ? <span className="badge" title="単価が設定に無いため、このモデルの費用は合計に入れていません">単価が無いため費用に入れない</span> : !r.avgCost && !subscription && <span className="badge">費用不明</span>}
                                {subscription && <span className="badge">定額</span>}
                                {(r.failedCount ?? 0) > 0 && <span className="badge warn" title="Agent が終了コード ≠ 0 で落ちたタスク。完了率・合格率には入れず、費用には含めます">落ちた {r.failedCount} 件</span>}
                              </span>
                            </td>
                            <td className="r">{r.count}</td>
                            <td className="r">{pct(r.completionRate)}</td>
                            <td className="r">
                              {r.passRate == null ? <span className="muted">{isVerifyExempt(r) ? '対象外' : '未実行'}</span> : (
                                <span className="bar">{pct(r.passRate)}<i><b className={r.passRate < minPassRate ? 'low' : ''} style={{ width: `${r.passRate * 100}%` }} /></i></span>
                              )}
                            </td>
                            <td className="r">{r.avgDurationMs == null ? '—' : elapsedText(r.avgDurationMs)}</td>
                            <td className="r">{r.avgExtraPrompts == null ? '—' : r.avgExtraPrompts.toFixed(1)}</td>
                            {hasSub && <PassMetricCells r={r} />}
                            <td className="r">{subscription ? '—' : <CostDisplay cost={r.avgCost ?? null} billing={r.billing} {...(r.costSource ? { source: r.costSource } : {})} compact />}</td>
                            <td className="r">{subscription ? '—' : usd(perPass?.amount ?? null)}</td>
                            {hasEq && <td className="r api-eq">{subscription && r.apiEquivalentCost ? usd(r.apiEquivalentCost.amount) : '—'}</td>}
                          </tr>
                        );
                      })}
                    </tbody>
                    {hasSub && mine.some((r) => r.billing !== 'subscription') && (
                      <tfoot>
                        <tr>
                          <td colSpan={9}>合計（API の費用のみ）</td>
                          <td className="r">{usd(apiTotal)}</td>
                          <td className="r">—</td>
                          {hasEq && <td className="r api-eq">—</td>}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </>
  );
}

type StatsData = { agentLabels: Record<string, string>; rows: StatsRow[]; kinds: string[]; recs: KindRecommend[]; subRecs: KindRecommend[]; thresholds: { minCount?: number; minPassRate?: number }; overalls: Record<string, Overall> };

// 前回の集計を期間ごとに覚えておき、開き直したときは骨組みを出さずにすぐ描く（届いた新しい値で一度だけ差し替える）
const statsCache = new Map<string, StatsData>();
const periodKey = (period: number | null) => String(period ?? 'all');
const overallOf = (r: StatsRow[]): Overall => (r[0] as { overall?: Overall } | undefined)?.overall ?? null;
const topKind = (kinds: string[], rows: StatsRow[]) => [...kinds].sort((a, b) => filterRows(rows, b).reduce((n, r) => n + r.count, 0) - filterRows(rows, a).reduce((n, r) => n + r.count, 0))[0] ?? '';

/** 一覧・種類・推奨・選んだ種類の集計をまとめて取り、そろってから一度に返す（届くたびに描き直すと画面がちらつく） */
async function loadStats(api: Api, period: number | null, picked: string | null): Promise<StatsData> {
  const [rows, opts] = await Promise.all([api.statsModels(undefined, period), api.taskOptions()]);
  const kinds = opts.taskKinds;
  const kind = picked ?? topKind(kinds, rows);
  const fetchRecs = (billing?: 'subscription') => Promise.all(kinds.map((k) => api.statsRecommend(k, billing).then((result): KindRecommend => ({ kind: k, result })).catch((): KindRecommend => ({ kind: k, result: null }))));
  const anySub = rows.some((r) => r.billing === 'subscription');
  const [recs, subRecs, kindRows] = await Promise.all([
    fetchRecs(),
    anySub ? fetchRecs('subscription') : Promise.resolve([] as KindRecommend[]),
    kind ? api.statsModels(kind, period).catch(() => null) : Promise.resolve(null),
  ]);
  const overalls: Record<string, Overall> = { '': overallOf(rows) };
  if (kind && kindRows) overalls[kind] = overallOf(kindRows);
  return { agentLabels: Object.fromEntries((opts.kinds ?? []).map((k) => [k.id, k.label])), rows, kinds, recs, subRecs, thresholds: opts.stats ?? {}, overalls };
}

/** テスト用: 覚えた集計を消す */
export function resetStatsCache() {
  statsCache.clear();
}

/** /stats */
export function Stats({ api, approvalVersion = 0, kind: urlKind, days, onChange }: { api: Api; approvalVersion?: number; kind?: string; days?: number | null; onChange?: (next: { kind?: string; days?: number | null }) => void }) {
  // 種類・期間はアドレス（?kind=&range=）が持つ。再読込・戻るで復元される
  const picked = urlKind ?? null;
  // 期間の初期値は過去 30 日（アドレスに range が無いとき）。null は「すべて」
  const period = days === undefined ? DEFAULT_DAYS : days;
  const [data, setData] = useState<StatsData | undefined>(() => statsCache.get(periodKey(period)));
  const [error, setError] = useState('');
  // 期間・承認の版が変わったら集計し直す。前回の値があればそれを出したまま、そろってから差し替える
  useEffect(() => {
    let live = true;
    setData(statsCache.get(periodKey(period)));
    loadStats(api, period, picked)
      .then((d) => {
        if (!live) return;
        statsCache.set(periodKey(period), d);
        setData(d);
      })
      .catch((e: unknown) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
    // 種類を変えたときは下の effect がその種類の集計だけを足す（ここでは取り直さない）
  }, [api, period, approvalVersion]);
  const rows = data?.rows ?? [];
  const kinds = data?.kinds ?? [];
  const kind = picked ?? topKind(kinds, rows);
  // 種類を切り替えたとき、その種類の件数を API（kind 指定）から取る
  useEffect(() => {
    if (!data || !kind || kind in data.overalls) return;
    let live = true;
    api.statsModels(kind, period).then((r) => {
      if (!live) return;
      setData((d) => {
        if (!d) return d;
        const next = { ...d, overalls: { ...d.overalls, [kind]: overallOf(r) } };
        statsCache.set(periodKey(period), next);
        return next;
      });
    }).catch(() => {});
    return () => { live = false; };
  }, [api, kind, data, period]);
  return (
    <>
      {error && <p className="error">{error}</p>}
      <StatsView rows={rows} kinds={kinds} kind={kind} onKind={(k) => onChange?.({ kind: k, days: period })} recommends={data?.recs ?? []} subscriptionRecommends={data?.subRecs ?? []} overall={data?.overalls[kind]} allOverall={data?.overalls['']} period={period} onPeriod={(d) => onChange?.({ kind: picked ?? undefined, days: d })} loading={!data && !error} agentLabels={data?.agentLabels} {...(data?.thresholds ?? {})} />
    </>
  );
}
