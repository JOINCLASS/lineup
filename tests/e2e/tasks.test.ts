// T10: タスク中心の実配線 e2e（buildApp + 実 PTY + 実 git）。2 タスク別モデル → 一覧 → 要対応が最上位 → 完了で取り込み
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app';
import { spawnPty } from '../../src/server/pty';
import { stopTaskAgents, withDefaults } from '../helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);
const DIALOG = resolve('tests/fixtures/real-claude-trust-dialog.ansi');

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(max?: number): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2et-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [
        // 確認画面の録画を流して待つ（要対応になる）
        { id: 'claude', label: 'Fake Claude', command: 'sh', args: ['-c', 'cat "$1"; sleep 300', 'sh', DIALOG], promptMode: 'ready' },
        // 入力待ちのまま待つ
        { id: 'gemini', label: 'Fake Gemini', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' },
      ],
      allowCustomModel: true,
      verifyCommands: ['true'],
      ...(max ? { maxConcurrentTasks: max } : {}),
    }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function start(max?: number) {
  const repo = makeRepo(max);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2et-store-')));
  const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  return { repo, call };
}
const body = (o: Record<string, unknown>) => ({ title: 'T', prompt: 'do it', kind: '調査', baseBranch: 'main', verifyCommand: '', ...o });
type Row = { id: string; state: string; model: string };

describe('e2e: タスク', () => {
  ptyTest('2 タスクを別モデルで作成 → 状態つきで一覧 → 要対応が最上位 → 完了で元ブランチに取り込み', async () => {
    const { repo, call } = await start();
    const a = await call('POST', '/api/tasks', body({ title: 'A', agentKind: 'gemini', model: 'gem-1' }));
    expect(a.statusCode).toBe(200);
    const b = await call('POST', '/api/tasks', body({ title: 'B', agentKind: 'claude', model: 'opus-x' }));
    expect(b.statusCode).toBe(200);
    const ta = a.json();
    const tb = b.json();

    let rows: Row[] = [];
    for (let i = 0; i < 100; i++) {
      rows = (await call('GET', '/api/tasks')).json();
      if (rows.length === 2 && rows.find((r) => r.id === tb.id)?.state === 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.model).sort()).toEqual(['gem-1', 'opus-x']);
    for (const r of rows) expect(['working', 'waiting', 'attention']).toContain(r.state);
    // 要対応（B）が最上位
    expect(rows[0].id).toBe(tb.id);
    expect(rows[0].state).toBe('attention');
    expect(rows[1].id).toBe(ta.id);

    // 完了: 変更を書いて complete → 元ブランチに取り込まれる
    const ws = (await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string }>;
    const w = ws.find((x) => x.id === ta.workspaceId)!;
    writeFileSync(join(w.path, 'feature.txt'), 'done\n');
    await stopTaskAgents(call, ta.workspaceId);
    const c = await call('POST', `/api/tasks/${ta.id}/complete`);
    expect(c.statusCode).toBe(200);
    expect(c.json().status).toBe('completed');
    expect(readFileSync(join(repo, 'feature.txt'), 'utf8')).toBe('done\n');
    expect((await call('GET', `/api/tasks/${ta.id}`)).json().state).toBe('done');
    await call('POST', `/api/tasks/${tb.id}/abort`);
  }, 60_000);

  ptyTest('上限 2 で 3 つ目の作成が拒否される', async () => {
    const { call } = await start(2);
    for (const t of ['1', '2']) expect((await call('POST', '/api/tasks', body({ title: t, agentKind: 'gemini', model: 'm' }))).statusCode).toBe(200);
    const r = await call('POST', '/api/tasks', body({ title: '3', agentKind: 'gemini', model: 'm' }));
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(r.json())).toMatch(/上限|2/);
    expect((await call('GET', '/api/tasks')).json()).toHaveLength(2);
  }, 60_000);
});
