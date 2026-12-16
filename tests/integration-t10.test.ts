// T10: 仕様の主要な流れ（作成→検証不合格→Merge 確認→完了／Discard）を本物の配線（buildApp + 実 PTY + 実 git）で通し、README とスクリーンショットの整合を確かめる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { stopTaskAgents, withDefaults } from './helpers';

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

async function start() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-t10-')));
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
      agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
      allowCustomModel: true,
      verifyCommands: ['true', 'false'],
    }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-t10-store-')));
  const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  return { call };
}
const body = (o: Record<string, unknown> = {}) => ({ title: 'T', prompt: 'do it', kind: '調査', agentKind: 'claude', baseBranch: 'main', ...o });

describe('統合: 主要な流れ', () => {
  ptyTest('model 空で作成して一覧に出て、未コミット変更ありの Discard は確認後に完了率へ反映される', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body({ model: '' }));
    expect(r.statusCode).toBe(200);
    const t = r.json();
    expect((await call('GET', '/api/tasks')).json().map((x: { id: string }) => x.id)).toEqual([t.id]);
    const ws = (await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string }>;
    writeFileSync(join(ws.find((w) => w.id === t.workspaceId)!.path, 'dirty.txt'), 'x');
    expect((await call('POST', `/api/tasks/${t.id}/abort`)).statusCode).toBe(409);
    const d = await call('POST', `/api/tasks/${t.id}/abort`, { confirmDiscardDirty: true });
    expect(d.statusCode).toBe(200);
    expect(d.json().status).toBe('discarded');
    const rows = (await call('GET', '/api/stats/models')).json() as Array<{ count: number; completionRate: number | null }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(1);
    expect(rows[0].completionRate).toBe(0);
  });

  ptyTest('検証不合格のタスクは了承なしで Merge できず、了承ありで完了する', async () => {
    const { call } = await start();
    const t = (await call('POST', '/api/tasks', body({ model: '', verifyCommand: 'false' }))).json();
    expect((await call('POST', `/api/tasks/${t.id}/verify`)).json().ok).toBe(false);
    await stopTaskAgents(call, t.workspaceId);
    expect((await call('POST', `/api/tasks/${t.id}/complete`)).statusCode).toBe(409);
    expect((await call('GET', `/api/tasks/${t.id}`)).json().status).toBe('active');
    const c = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(c.statusCode).toBe(200);
    expect(c.json().status).toBe('completed');
  });
});

describe('統合: README とスクリーンショット', () => {
  const en = readFileSync('README.md', 'utf8');
  const ja = readFileSync('README.ja.md', 'utf8');
  test('README.md は英語で必要な章を含む', () => {
    expect(en).not.toMatch(/[぀-ヿ一-鿿]/);
    for (const h of ['Quick start', 'Why', 'Agents and models', 'Safety', 'API', 'MCP', 'License']) expect(en, h).toContain(h);
    for (const w of ['git clone', 'npm ci', 'npm run app', 'npm run dev', 'verifyCommands', 'price', 'MIT', 'Lineup']) expect(en, w).toContain(w);
    expect(en).toContain('README.ja.md');
  });
  test('README.ja.md は日本語版で Lineup を名乗る', () => {
    expect(ja).toMatch(/[぀-ヿ]/);
    expect(ja).toContain('# Lineup');
  });
  test('画像リンクに切れが無く、ホームとタスク画面の画像がある', () => {
    for (const [f, text] of [['README.md', en], ['README.ja.md', ja]] as const) {
      const imgs = [...text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
      expect(imgs.length, f).toBeGreaterThanOrEqual(2);
      for (const p of imgs) expect(existsSync(p), `${f}: ${p}`).toBe(true);
    }
    expect(existsSync('docs/screenshots/home.png')).toBe(true);
    expect(existsSync('docs/screenshots/task.png')).toBe(true);
  });
});
