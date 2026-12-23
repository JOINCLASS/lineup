import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { StatsView, type KindRecommend } from '../src/web/components/StatsView';
import { filterRows } from '../src/web/statsViewState';
import { elapsedText, shortModel, unitText } from '../src/shared/format';
import { filterByPeriod } from '../src/server/statsAggregate';
import { parseRoute } from '../src/web/route';
import type { StatsRow } from '../src/server/statsAggregate';
import type { RecommendResult } from '../src/server/statsRecommend';

const row = (o: Partial<StatsRow> = {}): StatsRow => ({
  kind: '不具合修正', agentKind: 'claude', model: 'opus', count: 5, completionRate: 0.8, passRate: 0.8,
  avgDurationMs: 120000, avgExtraPrompts: 1.5, avgTokens: { input: 1000, output: 500 }, avgCost: { amount: 0.25, currency: 'USD' },
  insufficient: false, ...o,
});
const rows = [
  row(),
  row({ agentKind: 'codex', model: 'gpt-5-codex', count: 2, insufficient: true, avgCost: null, passRate: null }),
  row({ kind: '機能追加', model: 'sonnet', count: 7, avgCost: { amount: 0.5, currency: 'USD' } }),
];
const rec = (kind = '不具合修正'): { kind: string; result: RecommendResult } => ({
  kind,
  result: {
    recommendation: { agentKind: 'claude', model: kind === '機能追加' ? 'sonnet' : 'opus', count: 5, completionRate: 0.8, passRate: 0.8, avgCost: { amount: 0.25, currency: 'USD' }, avgTokens: null, avgDurationMs: 1000 },
    reason: null, basis: 'cost', excluded: [],
  },
});
const html = (r: StatsRow[], kind = '不具合修正', recs: KindRecommend[] = [rec(), rec('機能追加')]) =>
  renderToStaticMarkup(createElement(StatsView, { rows: r, kinds: ['不具合修正', '機能追加'], kind, onKind: () => {}, recommends: recs }));
const chart = (h: string) => h.split('<svg class="scatter')[1]?.split('</svg>')[0] ?? '';

describe('/stats（T6）', () => {
  test('全体の数字5つが表示される', () => {
    const h = html(rows);
    expect(h.match(/class="metric"/g)).toHaveLength(5);
    for (const t of ['タスク', '完了率', '検証合格率', '費用の合計', '合格1件あたりの費用']) expect(h).toContain(t);
  });
  test('種類を選ぶと散布図がその種類だけになる', () => {
    const two = [...rows, row({ kind: '機能追加', model: 'haiku', passRate: 0.5, avgCost: { amount: 0.1, currency: 'USD' } })];
    expect(chart(html(two, '機能追加'))).toContain('sonnet');
    expect(chart(html(two, '機能追加'))).toContain('haiku');
    expect(chart(html(two, '機能追加'))).not.toContain('opus');
    // 組み合わせが 1 つの種類は図が出ない（1 文）
    expect(html(rows, '機能追加')).toContain('sonnet だけ');
    expect(html(rows, '機能追加')).toContain('aria-pressed="true"');
    expect(filterRows(rows, '機能追加')).toHaveLength(1);
  });
  test('点のラベルが『Agent · モデル n件』になる', () => {
    expect(html(rows)).toMatch(/Claude Code · opus <tspan[^>]*>5件/);
  });
  test('軸の目盛りと単位が出る', () => {
    const h = html(rows);
    expect(h).toContain('100%');
    expect(h).toContain('$0.20');
    expect(h).toContain('1件あたりの平均費用（USD）');
    expect(h).toContain('合格率');
  });
  test('推奨の表は API の推奨そのもの（取得中・取得失敗を「実績がありません」と混ぜない）', () => {
    const table = (h: string) => h.split('種類ごとの推奨')[1].split('</table>')[0];
    // API が claude · sonnet を推奨 → 表にも散布図の推奨の点にも同じ組み合わせが出る
    const api: RecommendResult = { ...rec().result, recommendation: { ...rec().result.recommendation!, model: 'sonnet' } } as RecommendResult;
    const rs = [{ kind: '不具合修正', result: api }];
    const sonnetRows = [row({ model: 'sonnet' }), row({ model: 'opus', avgCost: { amount: 0.9, currency: 'USD' } })];
    const h = html(sonnetRows, '不具合修正', rs);
    const t = table(h);
    expect(t).toContain('Claude Code');
    expect(t).toContain('sonnet');
    expect(t).not.toContain('推奨なし');
    expect(chart(h)).toMatch(/sonnet <tspan[^>]*>5件 · 推奨/);
    // 取得中（entry なし）
    const loading = table(html(sonnetRows, '不具合修正', []));
    expect(loading).toContain('読み込み中');
    expect(loading).not.toContain('実績がありません');
    // 取得失敗
    expect(table(html(sonnetRows, '不具合修正', [{ kind: '不具合修正', result: null }]))).toContain('取得できませんでした');
    // API が推奨なしと返したときは理由をそのまま出す
    const none: RecommendResult = { recommendation: null, reason: '件数不足', basis: null, excluded: [] };
    expect(table(html(sonnetRows, '不具合修正', [{ kind: '不具合修正', result: none }]))).toContain('推奨なし · 件数不足');
  });
  test('種類の名前は欠けても title で全文が見える', () => {
    expect(html(rows)).toContain('class="kind-cell" title="不具合修正"');
  });
  test('推奨の点が区別される', () => {
    const h = html(rows);
    expect(h).toContain('lbl-rec');
    expect(h).toContain('推奨');
    expect(h).toContain('class="chart-legend"');
  });
  test('種類ごとの推奨の表と組み合わせの表がある', () => {
    const h = html(rows);
    expect(h).toContain('種類ごとの推奨');
    expect(h).toContain('の組み合わせ');
    expect(html(rows, '不具合修正')).toContain('実績不足');
    expect(html(rows, '不具合修正')).toContain('費用不明');
  });
  test('実績が無いとき空状態が出て、/stats に遷移できる', () => {
    expect(html([], '')).toContain('実績がありません');
    expect(parseRoute('/stats', '')).toEqual({ page: 'stats' });
  });
  test('minCount: 2 で凡例が「2 件以上」になる', () => {
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正', '機能追加'], kind: '不具合修正', onKind: () => {}, recommends: [], minCount: 2, minPassRate: 0.9 }));
    expect(h).toContain('2 件以上');
    expect(h).toContain('2 件未満（実績不足）');
    expect(h).not.toContain('3 件以上');
    expect(h).toContain('基準の合格率 90%');
  });
  test('横軸目盛りが 4〜6 本になる', () => {
    for (const costs of [[0.05], [0.25, 0.5], [3, 1.2], [12, 0.3], [0.001]]) {
      const rs = costs.map((c, i) => row({ model: `m${i}`, avgCost: { amount: c, currency: 'USD' } }));
      // 組み合わせが 1 つだと図が出ないので、同じ費用で合格率の違う相手を足す
      if (rs.length === 1) rs.push(row({ model: 'other', passRate: 0.6, avgCost: rs[0].avgCost }));
      const c = chart(html(rs));
      const ticks = c.match(/<text class="axis" x="[\d.]+" y="\d+" text-anchor="middle">\$/g) ?? [];
      expect(ticks.length, JSON.stringify(costs)).toBeGreaterThanOrEqual(4);
      expect(ticks.length, JSON.stringify(costs)).toBeLessThanOrEqual(6);
    }
  });
  test('点の名前が軸文字・他の名前と重ならない', () => {
    const rs = [
      row({ model: 'top', passRate: 1, avgCost: { amount: 0.1, currency: 'USD' } }),
      row({ model: 'bottom', passRate: 0.5, avgCost: { amount: 0.1, currency: 'USD' } }),
      row({ model: 'right', passRate: 0.7, avgCost: { amount: 1, currency: 'USD' } }),
      row({ model: 'near', passRate: 0.72, avgCost: { amount: 0.95, currency: 'USD' } }),
    ];
    const c = chart(html(rs));
    const W = 560, H = 276, L = 52, T = 28, B = 44;
    const boxes = [...c.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)"[^>]*>(.*?)<\/text>/g)].map((m) => {
      const w = m[4].replace(/<[^>]+>/g, '').length * 7;
      const x0 = m[3] === 'start' ? +m[1] : +m[1] - w;
      return { x0, x1: x0 + w, y0: +m[2] - 11, y1: +m[2] + 3 };
    });
    expect(boxes).toHaveLength(4);
    for (const b of boxes) {
      expect(b.x0).toBeGreaterThanOrEqual(L);
      expect(b.x1).toBeLessThanOrEqual(W);
      expect(b.y0).toBeGreaterThanOrEqual(T);
      expect(b.y1).toBeLessThanOrEqual(H - B);
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false)));
  });
  test('Stats 画面は API の件数から割り算だけで 89%・$1.575 を出す', () => {
    const overall = { passRate: 8 / 9, totalCost: { amount: 6.3, currency: 'USD' }, costPerPass: { amount: 1.575, currency: 'USD' } };
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], overall }));
    expect(h).toContain('89%');
    expect(h).toContain('$1.58');
    expect(h).not.toContain('$1.575');
    // 未検証だけなら合格率は出さない
    const none = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], overall: { ...overall, passRate: null, costPerPass: null } }));
    expect(none).not.toContain('89%');
  });
});

// 第5版V2 T6: D5（N115・N142・N143）・D6（N159・N160）・D7（N158・N164）
const read = (p: string) => readFileSync(p, 'utf8');
describe('D5: 対応表で直ったとされた残り', () => {
  test('N115 未知の種類の空の見出しは ID でなく「この種類」', () => {
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['feature'], kind: 'feature', onKind: () => {} }));
    expect(h).toContain('この種類の実績はありません');
    expect(h).not.toContain('featureの実績');
  });
  test('N142 「Workspace を開く」は等幅にしない', () => {
    expect(read('src/web/components/TaskView.tsx')).not.toMatch(/mono[^"]*">Workspace を開く/);
  });
  test('N143 「Agent は動いていません」は本文の書体の空の文', () => {
    for (const f of ['TaskView', 'Dashboard']) expect(read(`src/web/components/${f}.tsx`)).toContain('<p className="term-empty">Agent は動いていません</p>');
    expect(read('src/web/styles.css')).toMatch(/\.term-empty\s*\{[^}]*font-family:\s*var\(--font-sans\)/);
  });
});
describe('D6: Stats の図と費用', () => {
  test('N160 合格 1 件あたりの費用は 2 桁', () => {
    const overall = { passRate: 0.5, totalCost: { amount: 1, currency: 'USD' }, costPerPass: { amount: 0.925, currency: 'USD' } };
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], overall }));
    expect(h).toContain('$0.93');
    expect(h).not.toContain('$0.925');
  });
  test('N159 図は箱の幅に合わせ、縦軸の題は横書きで左端が欠けない', () => {
    const h = html(rows, '不具合修正');
    // 図の幅（viewBox）は箱の実測の幅に追従する
    expect(read('src/web/components/StatsView.tsx')).toContain('ResizeObserver');
    expect(h).toMatch(/<text class="axis-title"[^>]*text-anchor="start"[^>]*>合格率/);
  });
});
describe('D7: 1024px の Workspace', () => {
  test('N158 重ねた左の欄に幕があり、Esc・幕で閉じる', () => {
    const src = read('src/web/main.tsx');
    expect(src).toContain('side-scrim');
    expect(src).toMatch(/Escape/);
    expect(read('src/web/styles.css')).toMatch(/\.side-scrim\s*\{/);
  });
  test('N164 木の名前が切れても title で全部出る', () => {
    expect(read('src/web/components/FileTree.tsx')).toMatch(/title=\{e\.name\}/);
  });
});

describe('整形関数（T7）', () => {
  test('経過時間が 18分・8時間・1日 2時間 に丸められる', () => {
    const m = 60_000, h = 60 * m;
    expect(elapsedText(18 * m + 40_000)).toBe('18分');
    expect(elapsedText(8 * h + 25 * m)).toBe('8時間');
    expect(elapsedText(26 * h + 10 * m)).toBe('1日 2時間');
    expect(elapsedText(30_000)).toBe('30秒');
  });
  test('単位は数と単位が離れず、1 件でも複数形にしない', () => {
    expect(unitText(3, '件')).toBe('3件');
    expect(unitText(1, '件')).toBe('1件');
  });
  test('モデル名が短縮される', () => {
    expect(shortModel('claude-opus-4-1-20250805')).toBe('opus 4.1');
    expect(shortModel('claude-sonnet-4-5-20250929')).toBe('sonnet 4.5');
    expect(shortModel('opus')).toBe('opus');
    expect(shortModel('')).toBe('CLI の既定');
  });
});

describe('Stats の期間・図の規則（T7）', () => {
  test('期間変更で再集計される（期間外のタスクは数えない）', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    const day = 86_400_000;
    const t = (id: string, ago: number) => ({ id, createdAt: new Date(now - ago).toISOString(), finishedAt: new Date(now - ago).toISOString() }) as never;
    const tasks = [t('a', 1 * day), t('b', 10 * day), t('c', 60 * day)];
    expect(filterByPeriod(tasks, 7, now)).toHaveLength(1);
    expect(filterByPeriod(tasks, 30, now)).toHaveLength(2);
    expect(filterByPeriod(tasks, null, now)).toHaveLength(3);
  });
  test('期間選択が出て、選択中が押されている', () => {
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], period: 30, onPeriod: () => {} }));
    expect(h).toContain('aria-label="期間"');
    // 期間は選択の箱（FR-6）。閉じた状態の値が 30日で、選択肢に 7日・90日・すべてがある
    expect(h).toMatch(/role="combobox"[^>]*>\s*<span>30日<\/span>/);
    expect(h).toMatch(/aria-selected="true"[^>]*>30日/);
    for (const l of ['7日', '90日', 'すべて']) expect(h).toContain(`>${l}</li>`);
  });
  test('組み合わせが 1 つなら図なしで 1 文', () => {
    const h = html([row()]);
    expect(h).not.toContain('<svg class="scatter');
    expect(h).toContain('class="chart-one"');
    expect(h).toMatch(/Claude Code · opus だけ/);
  });
  test('同座標の点がまとめられる', () => {
    const rs = [row({ model: 'a' }), row({ model: 'b' }), row({ model: 'c', passRate: 0.5, avgCost: { amount: 1, currency: 'USD' } })];
    const c = chart(html(rs));
    expect(c.match(/<circle/g)).toHaveLength(2);
    // まとめたラベルにも Agent 名が残り、1 行ずつ並ぶ
    expect(c).toMatch(/Claude Code · a 5件.*Claude Code · b 5件/);
  });
  test('縦軸は 104% まで取り、目盛りは 100% まで', () => {
    const rs = [row({ model: 'a', passRate: 1 }), row({ model: 'b', passRate: 0.6, avgCost: { amount: 1, currency: 'USD' } })];
    const c = chart(html(rs));
    expect(c).toContain('data-ymax="1.04"');
    expect(c).not.toContain('110%');
  });
  test('表のモデルは短縮名で、日付つきの素の ID を出さない', () => {
    expect(html([row({ model: 'claude-opus-4-1-20250805' }), row({ model: 'sonnet' })])).not.toContain('20250805');
  });
});

describe('r10-#8: Stats の推奨表と図の名前', () => {
  test('推奨表は列幅固定の表で、箱の外へ出ない', () => {
    expect(html(rows)).toContain('table rec-table');
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toContain('.table.rec-table { table-layout: fixed; }');
  });
  test('図の名前の矩形が互いに重ならない', () => {
    const many = [0.1, 0.12, 0.14, 0.3].map((c, i) => row({ model: `m${i}`, avgCost: { amount: c, currency: 'USD' }, passRate: 0.9 - i * 0.01 }));
    const h = html(many);
    const texts = [...h.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="(start|end)"[^>]*>(.*?)<\/text>/g)];
    const boxes = texts.map((m) => {
      const label = m[4].replace(/<[^>]+>/g, '');
      const w = [...label].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 13 : 7), 0);
      const x = Number(m[1]), y = Number(m[2]);
      const x0 = m[3] === 'start' ? x : x - w;
      return { x0, x1: x0 + w, y0: y - 11, y1: y + 3 };
    });
    expect(boxes.length).toBeGreaterThan(1);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
    }
  });
});

describe('T7: 定額の Stats（billing 切り替え）', () => {
  const sub = (o: Partial<StatsRow> = {}) => row({
    agentKind: 'claude', model: 'sonnet', billing: 'subscription', avgCost: null, totalCost: null, passCount: 2, verifiedCount: 2,
    weightedTokensPerPass: 12345, workMsPerPass: 600000, limitHits: 3, apiEquivalentCost: null, ...o,
  });
  const api = (o: Partial<StatsRow> = {}) => row({ billing: 'api', model: 'opus', passCount: 4, verifiedCount: 5, totalCost: { amount: 1.5, currency: 'USD' }, ...o });
  const view = (r: StatsRow[]) => renderToStaticMarkup(createElement(StatsView, { rows: r, kinds: ['不具合修正'], kind: '不具合修正', onKind: () => {}, recommends: [] }));
  const tbody = (h: string) => h.split('<tbody>').pop()!.split('</tbody>')[0];

  test('定額の行に合格1件あたりの重み付きトークン・時間・上限停止が出る', () => {
    const h = view([sub()]);
    expect(h).toContain('重み付きトークン');
    expect(h).toContain('12,345');
    expect(h).toContain('10分');
    expect(h).toContain('3回');
  });
  test('合格 0 件のとき「—」が出る', () => {
    const h = tbody(view([sub({ passCount: 0, weightedTokensPerPass: null, workMsPerPass: null, limitHits: 0 })]));
    expect(h).not.toContain('12,345');
    expect(h).toContain('—');
  });
  test('混在時に「費用」と「API 換算」の見出しが出る', () => {
    const h = view([api(), sub({ apiEquivalentCost: { amount: 9.99, currency: 'USD' } })]);
    expect(h).toMatch(/<th[^>]*>費用<\/th>/);
    expect(h).toMatch(/<th[^>]*>API 換算/);
    expect(h).toContain('$9.99');
  });
  test('合計行は API の費用だけを集計し API 換算を含まない', () => {
    const h = view([api(), sub({ apiEquivalentCost: { amount: 9.99, currency: 'USD' } })]);
    const foot = h.split('<tfoot>')[1].split('</tfoot>')[0];
    expect(foot).toContain('$1.50');
    expect(foot).not.toContain('9.99');
    expect(foot).not.toContain('$11.49');
  });
  test('単価の無い定額では「API 換算」が出ない', () => {
    expect(view([sub()])).not.toContain('API 換算');
  });
  test('API 換算は小さく控えめ（--text-sm・secondary 色）で、表は横にはみ出さずスクロールできる', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    const eq = css.match(/\.table \.api-eq, \.table \.api-eq-h \{([^}]*)\}/)![1];
    expect(eq).toContain('var(--text-sm)');
    expect(eq).toContain('var(--text-secondary)');
    expect(css).toMatch(/\.tbl-wrap \{[^}]*overflow-x: auto/);
    expect(css).toMatch(/\.table\.sub-rec-table th \{[^}]*white-space: normal/);
  });
  test('API の行は従来どおり費用が主で表示される', () => {
    const h = view([api()]);
    expect(h).not.toContain('API 換算');
    expect(h).not.toContain('<tfoot>');
    expect(tbody(h)).toContain('$0.25');
  });
});

describe('T2: 調査の検証は対象外・ラベルは重ならない', () => {
  const res = row({ kind: '調査', model: 'r', count: 3, passRate: null, noChangeCount: 3, verifiedCount: 0, passCount: 0 });
  const one = (r: StatsRow) => renderToStaticMarkup(createElement(StatsView, { rows: [r], kinds: [r.kind], kind: r.kind, onKind: () => {} }));
  test('全件変更なしの行は「対象外」と出て「未実行」と出ない', () => {
    const h = one(res);
    expect(h).toContain('対象外');
    expect(h).not.toContain('未実行');
  });
  test('変更ありで検証していない行は従来どおり「未実行」', () => {
    expect(one(row({ passRate: null, noChangeCount: 0 }))).toContain('未実行');
  });
  test('近い点が密集しても名前の矩形は交差しない', () => {
    const many = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => row({ model: `m${i}`, agentKind: i % 2 ? 'codex' : 'claude', count: 19, passRate: 0.9 + (i % 3) * 0.01, avgCost: { amount: 0.3 + i * 0.03, currency: 'USD' } }));
    const h = renderToStaticMarkup(createElement(StatsView, { rows: many, kinds: ['不具合修正'], kind: '不具合修正', onKind: () => {} }));
    const boxes = [...chart(h).matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(start|end)"[^>]*>(.*?)<\/text>/g)].map((m) => {
      const w = [...m[4].replace(/<[^>]+>/g, '')].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 13 : 7), 0);
      const x0 = m[3] === 'start' ? +m[1] : +m[1] - w;
      return { x0, x1: x0 + w, y0: +m[2] - 11, y1: +m[2] + 3 };
    });
    expect(boxes.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
    }
  });
});

describe('第5版Q4 T2: 点の無い図', () => {
  test('データ点が無い図は軸を描かず、注記だけを出す', () => {
    const none = [row({ avgCost: null, passRate: null }), row({ agentKind: 'codex', model: 'gpt-5-codex', avgCost: null, passRate: null })];
    const h = html(none);
    expect(h).not.toContain('class="scatter"');
    expect(h).not.toContain('class="axis"');
    expect(h).toContain('図に出せる点がありません');
  });
});
