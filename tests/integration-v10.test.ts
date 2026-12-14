// T8: 実績の記録 → /stats → 作成画面の推奨を、擬似エージェントと実配線（TaskManager・buildApp）で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { TaskManager } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { StatsView } from '../src/web/components/StatsView';
import { Composer } from '../src/web/components/Composer';
import { agentChoices } from '../src/web/composeState';
import { modelsFor, type TaskOptions } from '../src/web/taskNewState';
import type { RecommendResult, StatsRow } from '../src/web/statsViewState';
import { withDefaults } from './helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const agentsMade: Agents[] = [];
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (agentsMade.length) await agentsMade.pop()!.stopAll();
  while (closers.length) await closers.pop()!();
});
const fake = () => ({ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true }) as never;
const KIND = '調査';

function setup() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 't');
  sh(repo, 'config', 'user.email', 't@t');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({
    agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
  }));
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'init');
  const storeDir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10s-')));
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10h-')));
  const agents = new Agents(60_000);
  agentsMade.push(agents);
  const cfg: TaskConfig = {
    models: [
      { agentKind: 'claude', model: 'opus', label: 'Opus', price: { input: 15, output: 75, currency: 'USD' } },
      { agentKind: 'claude', model: 'sonnet', label: 'Sonnet', price: { input: 3, output: 15, currency: 'USD' } },
    ] as never,
    taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 8, verifyCommands: ['true'], allowCustomModel: true,
    stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [],
  };
  const store = new TaskStore(repo, storeDir);
  const ws = new Workspaces(repo);
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => [fake()] as never, config: () => cfg, homeDir: home });
  /** 擬似エージェントで 1 件作り、検証して完了する。Claude Code の jsonl を用意してトークンを入れる */
  const runOne = async (model: string, kind = KIND) => {
    const t = await tm.create({ title: 'T', prompt: 'P', kind, agentKind: 'claude', model, baseBranch: 'main', verifyCommand: 'true' });
    const w = await ws.get(t.workspaceId);
    // 変更が 0 件の完了は「変更なしで完了」となり完了率・合格率の分子に入らないので、実際に変更を作る
    writeFileSync(join(w.path, 'change.txt'), t.id + '\n');
    const dir = join(home, '.claude', 'projects', w.path.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    const ts = new Date(Date.parse(t.createdAt) + 1).toISOString();
    writeFileSync(join(dir, 's.jsonl'), JSON.stringify({ timestamp: ts, message: { usage: { input_tokens: 100000, output_tokens: 100000 } } }) + '\n');
    await tm.verify(t.id);
    return tm.complete(t.id);
  };
  const app = async () => {
    const a = withDefaults(await buildApp({ repo, taskStoreDir: storeDir }));
    closers.push(() => a.close());
    return a;
  };
  return { repo, runOne, app };
}

const get = async (a: Awaited<ReturnType<ReturnType<typeof setup>['app']>>, url: string) =>
  (await a.inject({ method: 'GET', url })).json();

describe('第10版 統合（擬似エージェント・実配線）', () => {
  ptyTest('設定が無い状態で作成画面に opus・sonnet・haiku と CLI の既定モデルが出る', async () => {
    const a = await setup().app();
    const options = (await get(a, '/api/task-options')) as TaskOptions;
    expect(options.models.filter((m) => m.agentKind === 'claude').map((m) => m.model)).toEqual(['opus', 'sonnet', 'haiku']);
    expect(modelsFor(options, 'claude').map((m) => m.model)).toEqual(['opus', 'sonnet', 'haiku', '']);
    const choices = agentChoices({ options: { ...options, kinds: [{ id: 'claude', label: 'Claude Code', installed: true }] }, detections: [], stats: [], recommended: null });
    const html = renderToStaticMarkup(createElement(Composer, { draft: { prompt: '', kind: KIND, agentKind: 'claude', model: 'opus', baseBranch: 'main', verifyCommand: '' }, kindInferred: true, choices, kinds: [KIND], branches: ['main'], verifyCommands: [], busy: false, running: 0, limit: 4, openMenu: 'agent', onChange: () => {}, onMenu: () => {}, onStart: () => {} }));
    for (const s of ['opus', 'sonnet', 'haiku', 'CLI の既定']) expect(html).toContain(s);
  });

  ptyTest('2 つのモデルで複数件完了すると /stats に両方の行が出て、3 件未満に実績不足が出る', async () => {
    const { runOne, app } = setup();
    for (let i = 0; i < 3; i++) await runOne('sonnet');
    await runOne('opus');
    await runOne('opus');
    const a = await app();
    const rows = (await get(a, '/api/stats/models?kind=' + encodeURIComponent(KIND))) as StatsRow[];
    expect(rows.map((r) => r.model).sort()).toEqual(['opus', 'sonnet']);
    expect(rows.find((r) => r.model === 'sonnet')!.insufficient).toBe(false);
    expect(rows.find((r) => r.model === 'opus')!.insufficient).toBe(true);
    const html = renderToStaticMarkup(createElement(StatsView, { rows, kinds: [KIND], kind: KIND, onKind: () => {} }));
    expect(html).toContain('実績');
    expect(html).toContain('opus');
    expect(html).toContain('sonnet');
    expect(html.match(/badge warn">実績不足/g)).toHaveLength(1);
  });

  ptyTest('作成画面で種類を選ぶと基準を満たす安い方が初期選択され、根拠が出る。該当が無い種類では理由が出る', async () => {
    const { runOne, app } = setup();
    for (let i = 0; i < 3; i++) await runOne('sonnet');
    for (let i = 0; i < 3; i++) await runOne('opus');
    const a = await app();
    const options = (await get(a, '/api/task-options')) as TaskOptions;
    const rec = (await get(a, '/api/stats/recommend?kind=' + encodeURIComponent(KIND))) as RecommendResult;
    expect(rec.recommendation).toMatchObject({ agentKind: 'claude', model: 'sonnet' });

    const o = { ...options, kinds: [{ id: 'claude', label: 'Claude Code', installed: true }] };
    const choices = agentChoices({ options: o, detections: [], stats: [], recommended: rec.recommendation });
    expect(choices.usable.filter((c) => c.recommended)).toEqual([expect.objectContaining({ agentKind: 'claude', model: 'sonnet' })]);
    const html = renderToStaticMarkup(createElement(Composer, { draft: { prompt: '', kind: KIND, agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: '' }, kindInferred: true, choices, kinds: [KIND], branches: ['main'], verifyCommands: [], busy: false, running: 0, limit: 4, openMenu: 'agent', onChange: () => {}, onMenu: () => {}, onStart: () => {} }));
    expect(html).toContain('推奨');
    expect(html).toContain('opus'); // 利用者は変更できる（もう一方も選べる）

    const none = (await get(a, '/api/stats/recommend?kind=' + encodeURIComponent('機能追加'))) as RecommendResult;
    expect(none.recommendation).toBeNull();
    expect(none.reason).toBeTruthy();
    expect(agentChoices({ options: o, detections: [], stats: [], recommended: none.recommendation }).usable.some((c) => c.recommended)).toBe(false);
  });

  test('README と AGENTS.md に実績・/stats・推奨の記述がある', () => {
    for (const f of ['README.ja.md', 'AGENTS.md']) {
      const s = readFileSync(join(__dirname, '..', f), 'utf8');
      expect(s).toContain('/stats');
      expect(s).toContain('実績');
      expect(s).toContain('推奨');
    }
  });
});
