// T7: GET /api/stats/export（NDJSON・本文なし・トークン認証）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { TaskStore } from '../src/server/taskStore';
import type { Task } from '../src/shared/task';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-exp-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

const TOKEN = 'tok-export';

async function start() {
  const repo = makeRepo();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-exp-store-')));
  const store = new TaskStore(repo, dir);
  const mk = (id: string, finishedAt: string): Task =>
    ({
      id, title: 'SECRET-TITLE', prompt: 'SECRET-PROMPT', kind: '調査', agentKind: 'claude', model: 'opus', baseBranch: 'secret-branch',
      workspaceId: '/secret/ws/path', status: 'completed', createdAt: '2026-01-01T00:00:00.000Z', finishedAt,
      lastOutput: ['SECRET-OUTPUT'], finalDiff: { files: ['secret-file.ts'] },
      metrics: { durationMs: 1000, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: null },
    }) as unknown as Task;
  [mk('a', '2026-01-01T01:00:00.000Z'), mk('b', '2026-02-01T01:00:00.000Z'), mk('c', '2026-03-01T01:00:00.000Z')].forEach((t) => store.save(t));
  const app = withDefaults(await buildApp({ repo, token: TOKEN, taskStoreDir: dir, userConfigDir: dir }));
  cleanups.push(() => app.close());
  const call = (url: string, auth = true) => app.inject({ method: 'GET', url, headers: auth ? { authorization: 'Bearer ' + TOKEN } : {} });
  return { call, repo };
}

describe('GET /api/stats/export', () => {
  test('200・application/x-ndjson・1 件 1 行', async () => {
    const { call } = await start();
    const res = await call('/api/stats/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    const lines = res.body.split('\n').filter(Boolean);
    expect(lines).toHaveLength(3);
    const row = JSON.parse(lines[0]);
    expect(row.schemaVersion).toBe(1);
    expect(row.repoId).toMatch(/^[0-9a-f]{16}$/);
  });
  test('from・to で絞られる', async () => {
    const { call } = await start();
    const res = await call('/api/stats/export?from=2026-02-01&to=2026-02-28');
    expect(res.body.split('\n').filter(Boolean)).toHaveLength(1);
  });
  test('トークンなしは 401', async () => {
    const { call } = await start();
    expect((await call('/api/stats/export', false)).statusCode).toBe(401);
  });
  test('本文・パスが現れない', async () => {
    const { call, repo } = await start();
    const body = (await call('/api/stats/export')).body;
    for (const s of ['SECRET-TITLE', 'SECRET-PROMPT', 'SECRET-OUTPUT', 'secret-file.ts', 'secret-branch', '/secret/ws/path', repo]) expect(body).not.toContain(s);
  });
});
