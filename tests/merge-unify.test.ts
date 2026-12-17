// T2: Merge を mergeTask に統一（Workspace ルートとタスクルートが同じ関数を呼ぶ）
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { GitPanel } from '../src/web/components/GitPanel';
import { parseRoute } from '../src/web/route';
import { completeTask, mergeGate } from '../src/web/taskViewState';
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

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

async function start(agentArgs: string[] = ['-c', 'cat', 'sh'], extraAgent: Record<string, unknown> = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mu-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [{ id: 'mine', label: 'Fake', command: 'sh', args: agentArgs, promptMode: 'immediate', ...extraAgent }], allowCustomModel: true, verifyCommands: ['true', 'exit 1'], idleSeconds: 0.3 }),
  );
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'init');
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mu-store-')));
  const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const post = (url: string, payload?: unknown) => app.inject({ method: 'POST', url, payload: payload as never });
  const get = (url: string) => app.inject({ method: 'GET', url });
  const mk = async (verifyCommand?: string) => {
    const r = await post('/api/tasks', { title: 'T', prompt: 'do it', kind: '調査', agentKind: 'mine', model: 'm1', baseBranch: 'main', ...(verifyCommand ? { verifyCommand } : {}) });
    expect(r.statusCode).toBe(200);
    return r.json() as { id: string; workspaceId: string };
  };
  const settle = () => new Promise((r) => setTimeout(r, 1200)); // 出力が無いまま idleSeconds 経過 → 入力待ち
  const wsPath = async (wid: string) => ((await get('/api/workspaces')).json() as Array<{ id: string; path: string; branch: string }>).find((w) => w.id === wid)!;
  return { repo, post, get, mk, wsPath, settle };
}

// 指示を受けても何も出さず、すぐ止まる Agent（作業中にならない）
const idleArgs = ['-c', 'sleep 60', 'sh'];

describe('Workspace ルートの Merge は mergeTask と同じ条件・後片付け', () => {
  ptyTest('検証が未実行なら Workspace ルートでも拒否され、了承すると成功する', async () => {
    const { post, mk, wsPath, repo, settle } = await start(idleArgs);
    const t = await mk('true');
    const ws = await wsPath(t.workspaceId);
    await settle();
    writeFileSync(join(ws.path, 'new.txt'), 'x\n');
    const refused = await post(`/api/workspaces/${t.workspaceId}/merge`, { mode: 'ff' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toContain('検証');
    const ok = await post(`/api/workspaces/${t.workspaceId}/merge`, { mode: 'ff', acknowledgeUnverified: true });
    expect(ok.statusCode).toBe(200);
    expect(readFileSync(join(repo, 'new.txt'), 'utf8')).toBe('x\n');
  });

  ptyTest('検証が合格していれば了承なしで成功し、タスク完了・worktree・ブランチが片付く', async () => {
    const { post, get, mk, wsPath, repo, settle } = await start(idleArgs);
    const t = await mk('true');
    const ws = await wsPath(t.workspaceId);
    await settle();
    writeFileSync(join(ws.path, 'new.txt'), 'x\n');
    expect((await post(`/api/tasks/${t.id}/verify`)).statusCode).toBe(200);
    const r = await post(`/api/workspaces/${t.workspaceId}/merge`, { mode: 'ff' });
    expect(r.statusCode).toBe(200);
    const done = (await get(`/api/tasks/${t.id}`)).json();
    expect(done.status).toBe('completed');
    expect(done.cleanupLeftovers ?? []).toEqual([]);
    expect(existsSync(ws.path)).toBe(false);
    expect(git(repo, 'branch', '--list', ws.branch).trim()).toBe('');
    expect(((await get('/api/agents')).json() as Array<{ workspaceId: string; status: string }>).filter((a) => a.workspaceId === t.workspaceId && a.status !== 'exited')).toEqual([]);
  });

  ptyTest('タスクルートと Workspace ルートは同じ後片付け結果になる', async () => {
    const a = await start(idleArgs);
    const b = await start(idleArgs);
    const out: unknown[] = [];
    for (const [env, via] of [[a, 'task'], [b, 'workspace']] as const) {
      const t = await env.mk('true');
      const ws = await env.wsPath(t.workspaceId);
      await env.settle();
      writeFileSync(join(ws.path, 'f.txt'), 'x\n');
      await env.post(`/api/tasks/${t.id}/verify`);
      const url = via === 'task' ? `/api/tasks/${t.id}/complete` : `/api/workspaces/${t.workspaceId}/merge`;
      expect((await env.post(url, {})).statusCode).toBe(200);
      const d = (await env.get(`/api/tasks/${t.id}`)).json();
      out.push({ status: d.status, left: d.cleanupLeftovers ?? [], files: d.changedFiles, gone: !existsSync(ws.path) });
    }
    expect(out[0]).toEqual(out[1]);
  });

  ptyTest('Agent が作業中なら Workspace ルートは拒否する', async () => {
    const { post, mk, wsPath } = await start(['-c', 'while true; do echo working; sleep 0.1; done', 'sh']);
    const t = await mk();
    const ws = await wsPath(t.workspaceId);
    writeFileSync(join(ws.path, 'w.txt'), 'x\n');
    await new Promise((r) => setTimeout(r, 1500));
    const viaWs = await post(`/api/workspaces/${t.workspaceId}/merge`, { mode: 'ff' });
    expect(viaWs.statusCode).toBe(409);
    expect(viaWs.json().error).toContain('作業中');
  });
});

describe('r10-#2: 要対応・作業中の Merge はサーバーが拒否する', () => {
  ptyTest('要対応（確認画面）のタスクはタスク・Workspace どちらの Merge も既存のエラー形式で 409', async () => {
    const { post, get, mk, wsPath } = await start(['-c', 'echo "Proceed? (y/n)"; sleep 60', 'sh'], { attentionPattern: 'Proceed\\?', attentionReason: '確認画面が出ています' });
    const t = await mk();
    const ws = await wsPath(t.workspaceId);
    writeFileSync(join(ws.path, 'a.txt'), 'x\n');
    await new Promise((r) => setTimeout(r, 1500));
    expect((await get(`/api/tasks/${t.id}`)).json().state).toBe('attention');
    for (const url of [`/api/tasks/${t.id}/complete`, `/api/workspaces/${t.workspaceId}/merge`]) {
      const r = await post(url, { mode: 'ff', acknowledgeUnverified: true });
      expect(r.statusCode).toBe(409);
      expect(typeof r.json().error).toBe('string');
      expect(r.json().error).toContain('確認画面');
    }
    expect((await get(`/api/tasks/${t.id}`)).json().status).toBe('active');
  });

  ptyTest('作業中のタスクは /complete でも拒否される', async () => {
    const { post, mk } = await start(['-c', 'while true; do echo working; sleep 0.1; done', 'sh']);
    const t = await mk();
    await new Promise((r) => setTimeout(r, 1500));
    const r = await post(`/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toContain('作業中');
  });

  ptyTest('完了状態（入力待ち）なら Merge できる', async () => {
    const { post, get, mk, wsPath, settle } = await start(idleArgs);
    const t = await mk();
    const ws = await wsPath(t.workspaceId);
    await settle();
    writeFileSync(join(ws.path, 'ok.txt'), 'x\n');
    expect((await post(`/api/tasks/${t.id}/complete`, {})).statusCode).toBe(200);
    expect((await get(`/api/tasks/${t.id}`)).json().status).toBe('completed');
  });

  test('画面の Merge は要対応・作業中で無効になり理由が出る', () => {
    for (const state of ['attention', 'working']) {
      const g = mergeGate({ state, verify: 'passed' });
      expect(g.allowed).toBe(false);
      expect(g.reason).toBeTruthy();
    }
    expect(mergeGate({ state: 'waiting', verify: 'passed' }).allowed).toBe(true);
    expect(readFileSync(join(__dirname, '../src/web/components/WorkspaceView.tsx'), 'utf8')).toContain("task?.state === 'attention'");
  });

  test('r10-#1: ?file= 付き href は query を分けて parseRoute に渡すと Workspace ルートに解決される', () => {
    const href = '/workspaces/w1?file=src%2Fa.ts';
    const [p, s = ''] = href.split('?');
    expect(parseRoute(p, `?${s}`)).toEqual({ page: 'workspace', id: 'w1', file: 'src/a.ts' });
    expect(readFileSync(join(__dirname, '../src/web/main.tsx'), 'utf8')).toContain("href.split('?')");
  });
});

describe('Workspace 画面', () => {
  const props = { changes: [], message: '', mergeMode: 'ff' as const, conflicts: [], caps: null, onToggle() {}, onMessage() {}, onCommit() {}, onMergeMode() {}, onMerge() {}, onPush() {}, onPr() {} };
  test('タスクが作業中のとき Merge が無効で理由が出る', () => {
    const h = renderToStaticMarkup(createElement(GitPanel, { ...props, mergeDisabledReason: 'Agent の作業中は Merge できません。作業が終わるまで待ちます' }));
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*<svg[^>]*>.*?<\/svg>Merge<\/button>/s);
    expect(h).toContain('Agent の作業中は Merge できません');
  });
  test('作業中でなければ Merge は押せる', () => {
    expect(renderToStaticMarkup(createElement(GitPanel, props))).not.toContain('data-testid="merge-reason"');
  });
  test('Workspace 画面の Merge はタスク画面と同じ completeTask（確認ダイアログ）を通る', () => {
    const src = readFileSync('src/web/components/WorkspaceView.tsx', 'utf8');
    expect(src).toContain('completeTask(api, task.id');
    expect(src).toContain('api.merge(id, mergeMode, ack)');
  });
  test('確認ダイアログは検証が古いとき検証に触れ「検証を実行」を出す', async () => {
    const seen: Array<{ m: string; extra?: string }> = [];
    const api = { taskComplete: async () => ({}) } as never;
    const stale = { id: 't', workspaceId: 'w', verifyCommand: 'sh check.sh', verifyFreshness: 'stale', verifyResult: { ok: true, output: '', at: '2026-01-01T00:00:00Z', workspaceId: 'w', taskId: 't' }, changes: { files: 1 } } as never;
    const r = await completeTask(api, 't', (m, o) => { seen.push({ m, extra: o?.extraLabel }); return o?.extraLabel ? 'extra' : true; }, stale);
    expect(seen).toHaveLength(1);
    expect(seen[0].m).toContain('古い');
    expect(seen[0].extra).toBe('検証を実行');
    expect(r).toMatchObject({ ok: false, runVerify: true });
  });
  test('Workspace ルートは mergeTask を呼ぶ（同じ関数）', () => {
    const src = readFileSync('src/server/routes/index.ts', 'utf8');
    expect(src.match(/svc\.tasks\.mergeTask\(/g)?.length).toBe(2);
  });
});
