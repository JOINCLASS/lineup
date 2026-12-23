// T5: Settings › Agents の各行に billing / plan を追記表示する
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { AgentsView } from '../src/web/components/AgentsView';
import type { AgentDetection } from '../src/web/types';
import type { ModelOption } from '../src/web/taskNewState';

const det = (id: string): AgentDetection => ({ id, label: id, command: id, status: 'available', statusLabel: '使える', path: `/bin/${id}`, version: '1.0.0' } as AgentDetection);
const html = (models: ModelOption[]) => renderToStaticMarkup(createElement(AgentsView, {
  agents: [det('claude'), det('codex')], models, onRescan() {}, onCopy() {}, onRun() {},
}));
const row = (h: string, id: string) => h.match(new RegExp(`<details[^>]*id="${id}"[\\s\\S]*?</details>`))![0];
const m = (agentKind: string, extra: Partial<ModelOption> = {}): ModelOption => ({ agentKind, model: `${agentKind}-m`, label: 'm', ...extra });

describe('Agents の billing / plan 表示', () => {
  test('subscription の行に billing と plan が出る', () => {
    const r = row(html([m('claude', { billing: 'subscription', plan: 'Team' }), m('codex', { billing: 'api' })]), 'claude');
    expect(r).toContain('subscription');
    expect(r).toContain('Team');
  });
  test('api の行に billing が出る', () => {
    const r = row(html([m('claude', { billing: 'subscription' }), m('codex', { billing: 'api' })]), 'codex');
    expect(r).toContain('api');
  });
  test('plan 未設定なら plan は出ない', () => {
    const r = row(html([m('claude', { billing: 'subscription' }), m('codex', { billing: 'api' })]), 'codex');
    expect(r).not.toContain('data-plan');
  });
  test('billing 省略でも既定解決された値が出る', () => {
    const h = html([m('claude'), m('codex', { price: { input: 1, output: 2, currency: 'USD' } })]);
    expect(row(h, 'claude')).toContain('unknown'); // 単価も billing も無いモデルは不明（定額とは見なさない）
    expect(row(h, 'codex')).toContain('api');
  });
});

// 第5版V2 T6: D9（N161・N162・N165・N57）
describe('D9: Settings › Agents のモデル表記・並び・読み上げ名', () => {
  const full = (agents: AgentDetection[], models: ModelOption[]) => renderToStaticMarkup(createElement(AgentsView, { agents, models, onRescan() {}, onCopy() {}, onRun() {} }));
  test('モデル欄は「API: …・… ／ 定額: …」の 2 つにまとめ、API をモデルごとに繰り返さない', () => {
    const models = [
      m('claude', { model: 'opus', billing: 'api' }), m('claude', { model: 'sonnet', billing: 'api' }),
      m('claude', { model: 'haiku', billing: 'api' }), m('claude', { model: 'claude-max', billing: 'subscription' }),
    ];
    const r = row(full([det('claude')], models), 'claude');
    expect(r).toContain('API: opus・sonnet・haiku ／ 定額: claude-max');
    expect(r).not.toContain('opus API');
  });
  test('Agents は使える → 未導入の順（同じ状態では元の順を保つ）', () => {
    const none = { ...det('aider'), status: 'not-installed', statusLabel: '未導入', path: null } as unknown as AgentDetection;
    const h = full([none, det('claude'), det('codex')], []);
    const ids = [...h.matchAll(/<details[^>]*id="([a-z]+)"/g)].map((x) => x[1]);
    expect(ids).toEqual(['claude', 'codex', 'aider']);
  });
  test('チェックボックスの読み上げ名は「Stage」', () => {
    const src = readFileSync('src/web/components/GitPanel.tsx', 'utf8');
    expect(src).not.toContain('をステージ');
    expect(src).toContain('を Stage');
    expect(src).toContain('の Stage を外す');
  });
});
