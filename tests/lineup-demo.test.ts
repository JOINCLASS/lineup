// T10: LINEUP_DEMO 見本データ（開発モード限定）と、主要な流れの統合確認（本物の配線: buildApp + 実 git）
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { DEMO_MODELS, DEMO_SUBSCRIPTION_AGENT, demoAgentDetections, demoEnabled, loadLineupDemo } from '../src/server/lineupDemo';
import { resolveBilling } from '../src/shared/task';
import { spawnPty } from '../src/server/pty';
import { DEFAULT_TASK_KINDS } from '../src/server/taskConfig';
import { aggregateOverall, aggregateStats } from '../src/server/statsAggregate';
import { recommend } from '../src/server/statsRecommend';
import { TaskStore } from '../src/server/taskStore';
import { stopTaskAgents, withDefaults } from './helpers';
import { AGENT_NAMES } from '../src/shared/agentNames';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const tmp = (p: string) => realpathSync(mkdtempSync(join(tmpdir(), p)));
const ON = { LINEUP_DEMO: '1' };

describe('LINEUP_DEMO 見本データ', () => {
  test('見本データの Agents 検出結果で Claude Code・Codex CLI・Gemini CLI が使える', () => {
    const d = demoAgentDetections([
      { id: 'claude', label: 'Claude Code', command: 'claude' },
      { id: 'codex', label: 'Codex CLI', command: 'codex' },
      { id: 'gemini', label: 'Gemini CLI', command: 'gemini' },
      { id: 'aider', label: 'Aider', command: 'aider' },
    ]);
    expect(d.filter((x) => x.status === 'available').map((x) => x.label)).toEqual(['Claude Code', 'Codex CLI', 'Gemini CLI']);
  });

  test('開発モード + LINEUP_DEMO=1 のときだけ有効', () => {
    expect(demoEnabled(ON, true)).toBe(true);
    expect(demoEnabled(ON, false)).toBe(false);
    expect(demoEnabled({}, true)).toBe(false);
    expect(demoEnabled({ LINEUP_DEMO: '0' }, true)).toBe(false);
  });

  test('約10件で、全状態を含む', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    // 履歴（完了・Discard）は 30 件以上に拡充したため、履歴以外のタスクが約10件であることを確かめる
    const nonHistory = d.tasks.filter((t) => t.status !== 'completed' && t.status !== 'discarded');
    expect(nonHistory.length).toBeGreaterThanOrEqual(5);
    expect(nonHistory.length).toBeLessThanOrEqual(12);
    expect(d.tasks.length).toBeGreaterThanOrEqual(9);
    const states = new Set(d.tasks.map((t) => d.stateOf(t.id)));
    for (const s of ['attention', 'waiting', 'working', 'stopped', 'done', 'discarded', 'conflict']) expect(states.has(s as never)).toBe(true);
    expect(new TaskStore(d.repo, d.configDir).list()).toHaveLength(d.tasks.length);
  });

  test('見本データの種類はすべて既定の taskKinds に含まれる（リファクタリング等の別名は無い）', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    for (const t of d.tasks) expect(DEFAULT_TASK_KINDS, t.kind).toContain(t.kind);
    expect(d.tasks.some((t) => t.kind === 'リファクタ')).toBe(true);
    expect(d.tasks.map((t) => t.kind)).not.toContain('リファクタリング');
  });

  test('要対応・作業中（入力待ち含む）のタスクは擬似の Agent 出力と変更を持つ', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const live = d.tasks.filter((t) => ['attention', 'waiting', 'working'].includes(d.stateOf(t.id)));
    expect(live.length).toBeGreaterThanOrEqual(3);
    for (const t of live) {
      expect(t.demoOutput?.length, t.title).toBeGreaterThan(0);
      expect(t.lastDiff?.files.length, t.title).toBeGreaterThan(0);
    }
  });

  test('上限到達状態を含まない（実行中の数が上限未満）', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const running = d.tasks.filter((t) => ['attention', 'waiting', 'working'].includes(d.stateOf(t.id))).length;
    expect(running).toBeLessThan(4);
  });

  test('Terminal の PS1 は "$ " でホスト名・ユーザー名が出ない', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    expect(d.terminalEnv.PS1).toBe('$ ');
    expect(d.terminalEnv.PS1).not.toMatch(/\\[uh]|%n|%m|@/);
  });

  test('本番モードまたは未設定では読み込まれない', () => {
    const base = tmp('wb-demo-');
    expect(loadLineupDemo({ env: ON, dev: false, baseDir: base })).toBeNull();
    expect(loadLineupDemo({ env: {}, dev: true, baseDir: base })).toBeNull();
    expect(readdirSync(base)).toEqual([]);
  });

  test('費用合計は各タスク費用の和と一致する', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const sum = d.tasks.flatMap((t) => (t.metrics?.cost ? [t.metrics.cost.amount] : [])).reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThan(0);
    expect(aggregateOverall(d.tasks).totalCost!.amount).toBeCloseTo(sum, 10);
  });

  test('実リポジトリ・実設定に書き込まない', () => {
    const real = tmp('wb-real-');
    const before = readdirSync(real);
    const base = tmp('wb-demo-');
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: base })!;
    expect(d.repo.startsWith(base)).toBe(true);
    expect(d.configDir.startsWith(base)).toBe(true);
    expect(readdirSync(real)).toEqual(before);
  });

  test('見本データで API が応答する（タスク一覧・全体費用）', async () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const app = withDefaults(await buildApp({ repo: d.repo, taskStoreDir: d.configDir }));
    cleanups.push(() => app.close());
    const list = await app.inject({ method: 'GET', url: '/api/tasks' });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(d.tasks.length);
    const states = (list.json() as Array<{ state: string }>).map((t) => t.state);
    for (const s of ['attention', 'waiting', 'working', 'stopped', 'done']) expect(states).toContain(s);
    const stats = await app.inject({ method: 'GET', url: '/api/stats/models' });
    expect(stats.statusCode).toBe(200);
    expect((stats.json() as unknown[]).length).toBeGreaterThan(0);
  });
});

describe('LINEUP_DEMO 見本データの拡充（第5版F）', () => {
  const load = () => loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
  const LIVE = ['attention', 'waiting', 'working'];
  const KINDS = ['不具合修正', '機能追加', 'リファクタ'];

  test('Agent 稼働数が上限未満である', () => {
    const d = load();
    const running = d.tasks.filter((t) => LIVE.includes(d.stateOf(t.id))).length;
    expect(running).toBeGreaterThan(0);
    expect(running).toBeLessThan(4);
  });

  test('完了と Discard の履歴が 30 件以上ある', () => {
    const h = load().tasks.filter((t) => t.status === 'completed' || t.status === 'discarded');
    expect(h.length).toBeGreaterThanOrEqual(30);
  });

  test('各種類で 3 組合せ以上が各 3 件以上の実績を持つ', () => {
    const rows = aggregateStats(load().tasks, 3);
    for (const kind of KINDS) expect(rows.filter((r) => r.kind === kind && r.count >= 3).length, kind).toBeGreaterThanOrEqual(3);
    const combos = new Set(rows.map((r) => `${r.agentKind}/${r.model}`));
    for (const c of ['claude/sonnet', 'claude/opus', 'codex/gpt-5', 'gemini/gemini-2.5-pro']) expect(combos.has(c), c).toBe(true);
  });

  test('組合せごとに合格率・費用に差があり、種類ごとの推奨が異なる', () => {
    const rows = aggregateStats(load().tasks, 3);
    const recs: string[] = [];
    for (const kind of KINDS) {
      const mine = rows.filter((r) => r.kind === kind && r.count >= 3);
      expect(new Set(mine.map((r) => r.passRate)).size, kind).toBeGreaterThan(1);
      expect(new Set(mine.map((r) => r.avgCost?.amount.toFixed(3))).size, kind).toBeGreaterThan(1);
      const r = recommend(rows, kind, { minCount: 3 });
      expect(r.recommendation, kind).not.toBeNull();
      recs.push(`${r.recommendation!.agentKind}/${r.recommendation!.model}`);
    }
    expect(new Set(recs).size).toBe(3);
  });

  test('要対応・作業中・入力待ちの見本タスクは変更ファイルの差分と擬似 Terminal 出力を持つ', () => {
    const d = load();
    const live = d.tasks.filter((t) => LIVE.includes(d.stateOf(t.id)));
    expect(live.length).toBeGreaterThanOrEqual(3);
    for (const t of live) {
      expect(t.lastDiff!.files.length, t.title).toBeGreaterThan(0);
      for (const f of t.lastDiff!.files) expect(t.demoDiff?.[f], `${t.title}:${f}`).toMatch(/^@@/m);
      expect(t.demoOutput!.join('\n').length).toBeGreaterThan(0);
    }
    const att = live.find((t) => d.stateOf(t.id) === 'attention')!;
    expect(att.demoOutput!.join('\n')).toMatch(/よろしいですか/);
    expect(att.demoOutput!.join('\n')).not.toContain('端末');
  });

  test('全体の合計がタスク費用の和と一致し、完了＋Discard 件数が Stats の件数と一致する', () => {
    const d = load();
    const sum = d.tasks.flatMap((t) => (t.metrics?.cost ? [t.metrics.cost.amount] : [])).reduce((a, b) => a + b, 0);
    expect(aggregateOverall(d.tasks).totalCost!.amount).toBeCloseTo(sum, 10);
    const statsCount = aggregateStats(d.tasks, 3).reduce((a, r) => a + r.count, 0);
    const done = d.tasks.filter((t) => t.status === 'completed').length;
    const discarded = d.tasks.filter((t) => t.status === 'discarded').length;
    expect(discarded).toBeGreaterThan(0);
    expect(done + discarded).toBe(statsCount);
  });

  test('見本データの agent 値がすべて agentNames の対応表にある', () => {
    for (const t of load().tasks) expect(Object.keys(AGENT_NAMES), t.title).toContain(t.agentKind);
    expect(AGENT_NAMES.codex).toBe('Codex CLI');
  });

  test('見本データのタスク題名に重複が無く、末尾に（n）形式の連番が無い', () => {
    const titles = load().tasks.map((t) => t.title);
    expect(titles.filter((x, i) => titles.indexOf(x) !== i)).toEqual([]);
    for (const x of titles) expect(x).not.toMatch(/[（(]\d+[）)]\s*$/);
  });

  test('全見本タスクに単価（費用）が入っている', () => {
    for (const t of load().tasks) {
      // 定額の見本は費用の代わりに API 換算を持つ
      const c = t.metrics?.cost ?? t.metrics?.apiEquivalentCost ?? t.demoCost;
      expect(c, t.title).toBeTruthy();
      expect(c!.amount, t.title).toBeGreaterThan(0);
    }
  });

  test('LINEUP_DEMO が無い通常モードでは見本が読み込まれず、実タスクに擬似出力が無い', () => {
    const base = tmp('wb-demo-');
    expect(loadLineupDemo({ env: {}, dev: true, baseDir: base })).toBeNull();
    expect(loadLineupDemo({ env: ON, dev: false, baseDir: base })).toBeNull();
    expect(readdirSync(base)).toEqual([]);
    expect(new TaskStore(tmp('wb-real-repo-'), tmp('wb-real-cfg-')).list()).toEqual([]);
  });
});

describe('LINEUP_DEMO 見本の Workspace（T2）', () => {
  const base = tmp('wb-demo-');
  const d = loadLineupDemo({ env: ON, dev: true, baseDir: base })!;

  test('各タスクが実在するディレクトリの Workspace を持つ', () => {
    for (const t of d.tasks) {
      const w = d.workspaces[t.id];
      expect(w, t.title).toBeTruthy();
      expect(existsSync(w.path), t.title).toBe(true);
      expect(existsSync(join(w.path, 'README.md')), t.title).toBe(true);
      expect(w.id, t.title).toBe(t.workspaceId);
    }
    expect(new Set(d.tasks.map((t) => t.workspaceId)).size).toBe(d.tasks.length);
  });

  test('Workspace は一時フォルダ内にあり、リポジトリ本体を変更しない', () => {
    for (const w of Object.values(d.workspaces)) expect(w.path.startsWith(base)).toBe(true);
    expect(execFileSync('git', ['status', '--porcelain'], { cwd: d.repo, encoding: 'utf8' })).toBe('');
    expect(readdirSync(d.repo).sort()).toEqual(['.git', 'README.md', 'workbench.config.json']);
  });

  test('完了タスクが確定差分のファイル一覧を持ち、Workspace にそのファイルがある', () => {
    const done = d.tasks.filter((t) => t.status === 'completed');
    expect(done.length).toBeGreaterThan(0);
    for (const t of done) {
      expect(t.finalDiff!.files.length, t.title).toBeGreaterThan(0);
      expect(t.finalDiff!.filesChanged).toBe(t.finalDiff!.files.length);
      for (const f of t.finalDiff!.files) expect(existsSync(join(d.workspaces[t.id].path, f)), `${t.title}:${f}`).toBe(true);
    }
  });

  test('競合タスクが競合ファイルの一覧を持ち、件数と一致する', () => {
    const c = d.tasks.filter((t) => t.status === 'conflict');
    expect(c.length).toBeGreaterThan(0);
    for (const t of c) {
      expect(t.conflictFiles!.length).toBeGreaterThan(0);
      expect(t.finalDiff!.filesChanged).toBe(t.conflictFiles!.length);
      for (const f of t.conflictFiles!) expect(readFileSync(join(d.workspaces[t.id].path, f), 'utf8')).toContain('<<<<<<<');
    }
  });

  test('停止タスクが終了コードと最後の出力を持つ', () => {
    const s = d.tasks.filter((t) => d.stateOf(t.id) === 'stopped');
    expect(s.length).toBeGreaterThan(0);
    for (const t of s) {
      expect(Number.isInteger(t.demoExitCode)).toBe(true);
      expect(t.demoExitCode).not.toBe(0);
      expect(t.demoLastOutput!.join('\n').length).toBeGreaterThan(0);
    }
  });
});

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

async function startRepo() {
  const base = tmp('wb-t10i-');
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'] }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, taskStoreDir: tmp('wb-t10i-store-') }));
  cleanups.push(() => app.close());
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  const wsPathOf = async (workspaceId: string) => ((await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string }>).find((w) => w.id === workspaceId)!.path;
  return { repo, git, call, wsPathOf };
}
const body = { title: 'T', prompt: 'do it', kind: '調査', agentKind: 'claude', baseBranch: 'main' };

describe('統合: 主要な流れ', () => {
  ptyTest('作成 → Merge 成功 → 後始末 → 変更量が Merge 前後で同一', async () => {
    const { repo, call, wsPathOf } = await startRepo();
    const created = (await call('POST', '/api/tasks', body)).json();
    const id = created.id as string;
    const wsPath = await wsPathOf(created.workspaceId);
    writeFileSync(join(wsPath, 'b.txt'), 'new\n');
    execFileSync('git', ['add', '.'], { cwd: wsPath });
    execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', 'commit', '-m', 'work'], { cwd: wsPath });
    await stopTaskAgents(call, created.workspaceId);
    const done = await call('POST', `/api/tasks/${id}/complete`, { acknowledgeUnverified: true });
    expect(done.statusCode).toBe(200);
    const after = (await call('GET', `/api/tasks/${id}`)).json();
    expect(JSON.stringify(after)).toContain('b.txt');
    expect(existsSync(wsPath)).toBe(false);
    expect(execFileSync('git', ['branch', '--list'], { cwd: repo, encoding: 'utf8' }).trim().split('\n')).toHaveLength(1);
    expect(JSON.stringify((await call('GET', '/api/tasks')).json())).toContain('b.txt');
  });

  ptyTest('競合 → conflict → 解消手順 → Discard で discarded', async () => {
    const { git, repo, call, wsPathOf } = await startRepo();
    const created = (await call('POST', '/api/tasks', body)).json();
    const id = created.id as string;
    const wsPath = await wsPathOf(created.workspaceId);
    writeFileSync(join(wsPath, 'a.txt'), 'task side\n');
    execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', 'commit', '-am', 'task'], { cwd: wsPath, stdio: 'ignore' });
    writeFileSync(join(repo, 'a.txt'), 'main side\n');
    git('commit', '-am', 'main');
    await stopTaskAgents(call, created.workspaceId);
    const r = await call('POST', `/api/tasks/${id}/complete`, { acknowledgeUnverified: true });
    expect(r.statusCode).toBe(409);
    expect(JSON.stringify(r.json())).toContain('conflict');
    expect(JSON.stringify(r.json())).toContain('Discard');
    expect(existsSync(wsPath)).toBe(true);
    const d = await call('POST', `/api/tasks/${id}/abort`, { confirmDiscardDirty: true });
    expect(d.statusCode).toBe(200);
    expect(JSON.stringify((await call('GET', `/api/tasks/${id}`)).json())).toContain('discarded');
  });

  test('/api/agents/status と rescan が実配線で応答する', async () => {
    const { call } = await startRepo();
    const s = await call('GET', '/api/agents/status');
    expect(s.statusCode).toBe(200);
    expect(JSON.stringify(s.json())).toContain('claude');
    expect((await call('POST', '/api/agents/rescan')).statusCode).toBe(200);
  });
});

describe('LINEUP_DEMO 定額 Agent と上限記録（第5版P）', () => {
  const NOW = Date.parse('2026-06-01T12:00:00Z');
  const load = () => loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-'), now: NOW })!;
  const isSub = (t: { agentKind: string; model: string }) => t.agentKind === DEMO_SUBSCRIPTION_AGENT.agentKind && t.model === DEMO_SUBSCRIPTION_AGENT.model;

  test('billing=subscription の Agent が 1 つ含まれる', () => {
    const d = load();
    expect(d.tasks.filter(isSub).length).toBeGreaterThan(0);
    expect(resolveBilling(DEMO_MODELS.find(isSub) as never)).toBe('subscription'); // 見本の設定が billing: subscription を明示する
  });

  test('定額 Agent のタスクに limitHits>0 の metrics がある', () => {
    const hit = load().tasks.filter(isSub).filter((t) => (t.metrics?.limitHits ?? 0) > 0);
    expect(hit.length).toBeGreaterThan(0);
    expect(hit[0].metrics!.limitWaitMs).toBeGreaterThan(0);
  });

  test('直近 5 時間の上限ヒットが固定時刻で再現できる', () => {
    const d = load();
    expect(d.limitHits).toHaveLength(1);
    const h = d.limitHits[0];
    expect(h.agentKind).toBe(DEMO_SUBSCRIPTION_AGENT.agentKind);
    expect(h.model).toBe(DEMO_SUBSCRIPTION_AGENT.model);
    expect(NOW - Date.parse(h.hitAt)).toBeLessThan(5 * 3_600_000);
    expect(NOW - Date.parse(h.hitAt)).toBeGreaterThan(0);
    expect(Date.parse(h.resetsAt)).toBeGreaterThan(Date.parse(h.hitAt));
    expect(load().limitHits).toEqual(d.limitHits);
  });

  test('既存のデモの Agent・タスクが変わっていない', () => {
    const base = load().tasks.filter((t) => !isSub(t));
    expect(base.slice(0, 10).map((t) => t.id)).toEqual(Array.from({ length: 10 }, (_, i) => `demo-${String(i + 1).padStart(2, '0')}`));
    expect(base[0].title).toBe('ルーティングの見直し');
    expect(new Set(base.map((t) => `${t.agentKind}/${t.model}`))).toEqual(new Set(['claude/sonnet', 'claude/opus', 'codex/gpt-5', 'gemini/gemini-2.5-pro']));
    expect(base.every((t) => (t.metrics?.limitHits ?? 0) === 0)).toBe(true);
  });
});
