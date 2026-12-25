// T6: Merge・状態の残り（早送り拒否・409 の文言・「不明」の title・Discard の終了コード・再起動後の主ボタン）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskManager } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { isFailedTask } from '../src/shared/task';
import { AgentsView } from '../src/web/components/AgentsView';
import { TaskViewView } from '../src/web/components/TaskView';
import { ApiError, MergeConflictError } from '../src/web/errors';
import { completeTask } from '../src/web/taskViewState';
import { runMerge } from '../src/web/gitPanelState';
import type { AgentDetection } from '../src/web/types';
import type { TaskRow } from '../src/web/taskListState';

const GIT_FF = 'fatal: Not possible to fast-forward, aborting.';
const noConfirm = () => true;

describe('早送り拒否（FR-14）', () => {
  test('Workspace の Merge: git の英文を出さず「Base を取り込んで直す」へ進める', async () => {
    const api = { merge: async () => { throw new MergeConflictError(GIT_FF, []); } } as never;
    const r = await runMerge(api, 'w', 'ff');
    expect(r.ok).toBe(false);
    const text = (r as { reason: string }).reason;
    expect(text).not.toMatch(/fast-forward|fatal/i);
    expect(text).toContain('Base を取り込んで直す');
  });
  test('タスク画面の Merge も同じ知らせ', async () => {
    const api = { taskComplete: async () => { throw new ApiError(`取り込みに失敗: ${GIT_FF}`); } } as never;
    const r = await completeTask(api, 't', noConfirm, undefined);
    expect(r.ok).toBe(false);
    const text = (r as { error: string }).error;
    expect(text).not.toMatch(/fast-forward|fatal/i);
    expect(text).toContain('Base を取り込んで直す');
  });
});

describe('409 の文言（FR-15）', () => {
  test('競合以外の拒否理由に「Stage・Commit して」を固定で付けない', async () => {
    const api = { taskComplete: async () => { throw new ApiError('Agent の作業中は Merge できない。作業が終わるまで待つ'); } } as never;
    const r = await completeTask(api, 't', noConfirm, undefined);
    const text = (r as { error: string }).error;
    expect(text).toContain('Agent の作業中');
    expect(text).not.toContain('Stage・Commit');
  });
  test('競合は競合ファイルを示し、固定の「Stage・Commit して」は付けない', async () => {
    const api = { taskComplete: async () => { throw new MergeConflictError('取り込みに失敗: 衝突しました: a.ts', ['a.ts']); } } as never;
    const r = await completeTask(api, 't', noConfirm, undefined);
    const text = (r as { error: string }).error;
    expect(text).toContain('a.ts');
    expect(text).not.toContain('Stage・Commit');
  });
});

describe('状態「不明」の title（FR-16）', () => {
  const det = (o: Partial<AgentDetection>): AgentDetection => ({ id: 'gemini', label: 'Gemini', command: 'gemini', status: 'unknown', statusLabel: '不明', path: '/bin/gemini', version: '0.1.0', installCommand: null, ...o });
  test('版が取れている「不明」にも状態の欄へ理由の title が付く', () => {
    const h = renderToStaticMarkup(createElement(AgentsView, { agents: [det({})], onRescan() {}, onCopy() {}, onRun() {} }));
    expect(h).toMatch(/<span class="status s-neutral"[^>]*title="[^"]+"/);
  });
  test('使える状態には付けない', () => {
    const h = renderToStaticMarkup(createElement(AgentsView, { agents: [det({ status: 'available', statusLabel: '使える' })], onRescan() {}, onCopy() {}, onRun() {} }));
    expect(h).not.toMatch(/<span class="status s-done"[^>]*title=/);
  });
});

describe('再起動後の主ボタン（FR-18）', () => {
  const row = (o: Record<string, unknown>): TaskRow => ({
    id: 't1', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
    workspaceId: 'w', status: 'active', state: 'stopped', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    changes: { files: 0, added: 0, deleted: 0 }, ...o,
  }) as never;
  const primaries = (t: TaskRow) => [...renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [], selected: null, busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {}, onRestart: () => {},
  })).matchAll(/<button[^>]*class="btn primary"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  test('Lineup の再起動で止まった変更なしのタスクは「起動し直す」が primary', () => {
    expect(primaries(row({ agentLost: true }))).toEqual(['起動し直す']);
  });
});

const ptyAvailable = (() => { try { spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill(); return true; } catch { return false; } })();
const made: Agents[] = [];
const dirs: string[] = [];
afterEach(async () => {
  while (made.length) await made.pop()!.stopAll();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

describe('Discard の終了コード（FR-17）', () => {
  test.skipIf(!ptyAvailable)('Discard で止めた Agent の終了コードは失敗に数えない', async () => {
    const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-ms-')));
    const data = realpathSync(mkdtempSync(join(tmpdir(), 'wb-msd-')));
    dirs.push(repo, data);
    sh(repo, 'init', '-q', '-b', 'main');
    sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
    const agents = new Agents(60_000);
    made.push(agents);
    const kinds = [{ id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true }] as never;
    const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 2, verifyCommands: [], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
    const store = new TaskStore(repo, data);
    const ws = new Workspaces(repo);
    const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => kinds, config: () => cfg });
    // Agent の終了を task に記録する（app.ts と同じ配線）
    agents.onState = (id, state) => {
      const ag = agents.list().find((a) => a.id === id);
      if (ag) tm.recordAgentState(ag.workspaceId, state, state === 'exited' ? { exitCode: ag.exitCode, lastOutput: ag.lastOutput, stoppedBy: ag.stoppedBy } : undefined, ag.id);
    };
    const t = await tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' } as never);
    await tm.abort(t.id);
    await new Promise((r) => setTimeout(r, 300));
    const saved = store.get(t.id)!;
    expect(saved.status).toBe('discarded');
    expect(isFailedTask(saved)).toBe(false);
  });
});
