// 監査 作業項目 14〜16 の完了の条件（docs/audit-items-11-20.md）を DOM・ソースで確かめる
//   14 作業場の作成をモーダルにする … ダッシュボード（左の欄の「＋作業場」・作成モーダル）
//   15 比較の統合 … 比較画面（/compare と試行の比較）
//   16 採用の確認を両画面で揃える … 比較画面と試行の詳細画面
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CreateWorkspaceDialog } from '../src/web/components/CreateWorkspaceDialog';
import { Dashboard } from '../src/web/components/Dashboard';
import { Sidebar } from '../src/web/components/Sidebar';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { CompareBoard } from '../src/web/components/CompareBoard';
import { RunDetail } from '../src/web/components/Runs';
import { adoptSummary } from '../src/web/runsState';
import type { AgentKind, AgentSession, CompareCandidate, RunCompareData, RunGroup, Workspace } from '../src/web/types';

const read = (p: string) => readFileSync(p, 'utf8');
const noop = () => {};
const text = (h: string) => h.replace(/<[^>]*>/g, '');

const ws = (id: string, branch: string): Workspace => ({ id, branch, path: `/w/${id}`, changedCount: 0 }) as unknown as Workspace;
const agent: AgentSession = { id: 'a1', workspaceId: 'w1', kindId: 'fake-a', status: 'idle', exitCode: null, startedAt: 0, lastOutput: '' };
const kinds: AgentKind[] = [{ id: 'fake-a', label: '擬似エージェントA', command: 'a', args: [], installed: true }];

describe('項番 14: 作業場の作成をモーダルにする', () => {
  test('作成はモーダル（dialog）で開く', () => {
    const html = renderToStaticMarkup(createElement(CreateWorkspaceDialog, { api: {} as never, onCreated: noop, onCancel: noop }));
    expect(html).toContain('modal-backdrop');
    expect(html).toMatch(/role="dialog"[^>]*aria-modal="true"/);
    expect(html).toContain('作業場を作成');
    expect(html).toContain('stack-form');
  });
  test('「＋作業場」はサイドバーにあり、ダッシュボードにはインラインの作成フォームを置かない', () => {
    const side = renderToStaticMarkup(createElement(Sidebar, { workspaces: [], onAdd: noop }));
    expect(side).toMatch(/<button[^>]*>＋作業場<\/button>/);
    const main = read('src/web/main.tsx');
    expect(main).not.toMatch(/route\.page === 'dashboard' && <CreateWorkspaceDialog/);
    expect(main).toMatch(/\{creating && \(\s*<CreateWorkspaceDialog/);
  });
  test('作成後はその作業場へ移動する', () => {
    const main = read('src/web/main.tsx');
    expect(main).toMatch(/onCreated=\{\(id\)[^}]*workspaceHref\(id\)/s);
  });
  test('作業場に着いたら「エージェントを起動」が主ボタンで出る', () => {
    const html = renderToStaticMarkup(createElement(AgentTabs, { agents: [], kinds, active: null, onSelect: noop, onStop: noop, onLaunch: noop }));
    expect(html).toMatch(/<button[^>]*class="primary"[^>]*>エージェントを起動<\/button>/);
  });
  test('ダッシュボードの最上部が一覧になる', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [ws('w1', 'feat/a')], agents: [agent], kinds, now: 1 }));
    expect(html.startsWith('<div class="grid">')).toBe(true);
  });
});

describe('項番 15: 比較の統合', () => {
  const cand = (id: string, branch: string): CompareCandidate =>
    ({ id, branch, kind: 'fake-a', changedFiles: 2, additions: 3, deletions: 1, verify: { state: 'passed' }, score: { total: 80, breakdown: { diff: 10, verify: 60 }, reasons: ['検証成功'] }, elapsedMs: 1000 }) as unknown as CompareCandidate;
  const data = { runId: 'r1', baseBranch: 'main', adopted: null, verifyCommand: null, candidates: [cand('w1', 'try/a'), cand('w2', 'try/b')] } as unknown as RunCompareData;
  const Editor = (p: { original: string; modified: string }) => createElement('div', { className: 'stub-diff', 'data-o': p.original, 'data-m': p.modified });
  const board = (o: object = {}) =>
    renderToStaticMarkup(createElement(CompareBoard, { data, a: 'w1', b: 'w2', files: ['x.ts'], file: 'x.ts', diff: { file: 'x.ts', a: { exists: true, content: 'AAA' }, b: { exists: true, content: 'BBB' } }, onPick: noop, onFile: noop, onVerify: noop, onAdopt: noop, Editor, ...o }));
  test('候補は 1 枚のカードで、表と重複しない', () => {
    const html = board();
    expect(html).not.toContain('<table');
    expect((html.match(/class="cand-col/g) ?? []).length).toBe(2);
    expect((html.match(/総合点/g) ?? []).length).toBe(2);
  });
  test('「左に表示」「右に表示」で選ぶ', () => {
    const html = board();
    expect((html.match(/>左に表示</g) ?? []).length).toBe(2);
    expect((html.match(/>右に表示</g) ?? []).length).toBe(2);
    expect(html).not.toContain('type="radio"');
  });
  test('差分は Monaco の左右差分（original / modified）に渡す', () => {
    expect(board()).toMatch(/data-o="AAA" data-m="BBB"/);
    expect(read('src/web/main.tsx')).toMatch(/Editor=\{MonacoDiff\}/);
  });
});

describe('項番 16: 採用の確認を両画面で揃える', () => {
  const cand = (id: string, branch: string): CompareCandidate =>
    ({ id, branch, kind: 'k', changedFiles: 0, additions: 0, deletions: 0, verify: { state: 'not-run' }, score: null }) as unknown as CompareCandidate;
  const adoptedData = { runId: 'r1', baseBranch: 'main', adopted: { workspaceId: 'w1', at: 1 }, verifyCommand: null, candidates: [cand('w1', 'try/a'), cand('w2', 'try/b')] } as unknown as RunCompareData;
  test('比較画面からの採用にも確認が出る', () => {
    expect(read('src/web/main.tsx')).toMatch(/onAdopt=\{\(wid\) => \{[^}]*confirm\(/s);
  });
  test('採用後は採用ボタンを隠す（比較画面）', () => {
    const html = renderToStaticMarkup(createElement(CompareBoard, { data: adoptedData, a: 'w1', b: 'w2', files: [], onPick: noop, onFile: noop, onVerify: noop, onAdopt: noop }));
    expect(html).not.toMatch(/<button[^>]*>採用<\/button>/);
    expect(html).toContain('採用済み');
  });
  test('採用後は採用ボタンを隠す（詳細画面）', () => {
    const run = { id: 'r1', shortName: 's', baseBranch: 'main', instruction: 'i', adopted: { workspaceId: 'w1', at: 1 }, items: [{ workspaceId: 'w1', branch: 'try/a', kind: 'k' }, { workspaceId: 'w2', branch: 'try/b', kind: 'k' }] } as unknown as RunGroup;
    const html = renderToStaticMarkup(createElement(RunDetail, { run, cleanup: false, busy: false, error: '', result: null, onCleanup: noop, onAdopt: noop }));
    expect(html).not.toContain('これを採用');
  });
  test('結果の文はブランチ名と日本語（ID・英語の理由を出さない）', () => {
    const s = adoptSummary({ mode: 'merge', committed: true, removed: [], kept: [{ workspaceId: '6a25abcd', reason: 'workspace has uncommitted changes' }] }, (id) => (id === '6a25abcd' ? 'try/login-fake-b' : id));
    expect(s).toContain('try/login-fake-b（未コミットの変更があるため残しました）');
    expect(s).not.toContain('6a25');
    expect(s).not.toMatch(/uncommitted|merge|ff/);
    expect(text(s)).toContain('採用しました');
  });
});
