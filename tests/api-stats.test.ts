// T6: 成績の HTTP API と MCP（stats_models / stats_recommend）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { createMcp } from '../src/mcp/server';
import { TaskStore } from '../src/server/taskStore';
import type { Task, TaskMetrics } from '../src/shared/task';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apis-')));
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

const metrics = (o: Partial<TaskMetrics> = {}): TaskMetrics => ({
  durationMs: 1000, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done',
  filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: null, ...o,
});

const K1 = '調査';
const K2 = '機能追加';
const q = (p: string, kind: string) => p + '?kind=' + encodeURIComponent(kind);

async function start(token?: string) {
  const repo = makeRepo();
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apis-store-')));
  const store = new TaskStore(repo, dir);
  const mk = (i: number, kind: string, model: string): Task =>
    ({ id: 't' + i, title: 'x', prompt: 'p', kind, agentKind: 'claude', model, baseBranch: 'main', workspaceId: 'w', status: 'completed', createdAt: new Date().toISOString(), metrics: metrics({ tokens: { input: 10, output: 2, cacheRead: 300, cacheWrite: 40 } }) }) as unknown as Task;
  [mk(1, K1, 'opus'), mk(2, K1, 'opus'), mk(3, K1, 'opus'), mk(4, K2, 'sonnet')].forEach((t) => store.save(t));
  const app = withDefaults(await buildApp({ repo, token, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const auth: Record<string, string> = token ? { authorization: 'Bearer ' + token } : {};
  const call = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers: { ...auth, ...headers } });
  return { app, call };
}

describe('T5: 全体費用', () => {
  async function seeded(tasks: Array<Partial<Task>>) {
    const repo = makeRepo();
    // 設定に行の無いモデルは不明（費用に入れない）。この試験は費用の合計の流れを見るので定額と明示する
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ models: [{ agentKind: 'claude', model: 'opus', billing: 'subscription' }] }));
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apis-store-')));
    const store = new TaskStore(repo, dir);
    tasks.forEach((o, i) =>
      store.save({ id: 'c' + i, title: 'x', prompt: 'p', kind: K1, agentKind: 'claude', model: 'opus', baseBranch: 'main', workspaceId: 'w', status: 'completed', createdAt: '2026-02-0' + (i + 1) + 'T00:00:00Z', ...o } as Task),
    );
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    return (await app.inject({ method: 'GET', url: '/api/stats/models' })).json() as Array<Record<string, any>>;
  }
  test('費用合計・合格1件あたり費用・期間が入り、合計は各タスクの和と一致する', async () => {
    const m = (amount: number, verifyResult: 'passed' | 'failed') => metrics({ verifyResult, cost: { amount, currency: 'USD' } });
    const rows = await seeded([{ metrics: m(1, 'passed') }, { metrics: m(2, 'failed') }, { metrics: m(3, 'passed') }]);
    expect(rows[0].overall.totalCost).toEqual({ amount: 6, currency: 'USD' });
    // 既定のモデルは subscription。API 課金の合格が 0 件なので分母が無く null（分母の規則は stats-cost-per-pass.test.ts）
    expect(rows[0].overall.costPerPass).toBeNull();
    expect(rows[0].overall.period.from).toBe('2026-02-01T00:00:00Z');
    expect(rows[0].overall.period.to).toBe('2026-02-03T00:00:00Z');
  });
  test('API が verifiedCount・passCount・costedPassCount を返す', async () => {
    const c = (amount: number) => ({ amount, currency: 'USD' });
    const rows = await seeded([
      { metrics: metrics({ verifyResult: 'passed', cost: c(1) }) },
      { metrics: metrics({ verifyResult: 'passed', cost: null }) },
      { metrics: metrics({ verifyResult: 'failed', cost: c(2) }) },
      { metrics: metrics({ verifyResult: 'notRun', cost: c(3) }) },
      { metrics: metrics({ verifyResult: 'failed', outcome: 'abandoned' }) },
    ]);
    expect(rows[0].overall).toMatchObject({ verifiedCount: 4, passCount: 2, passRate: 0.5, costedPassCount: 1, totalCost: { amount: 6 } });
  });
  test('合格0件でも破綻しない', async () => {
    const rows = await seeded([{ metrics: metrics({ verifyResult: 'failed', cost: { amount: 1, currency: 'USD' } }) }]);
    expect(rows[0].overall.costPerPass).toBeNull();
    expect(rows[0].overall.totalCost.amount).toBe(1);
  });
});

describe('成績 API', () => {
  test('models は種類で絞り込める', async () => {
    const { call } = await start();
    const all = (await call('/api/stats/models')).json() as Array<{ kind: string }>;
    expect(new Set(all.map((r) => r.kind))).toEqual(new Set([K1, K2]));
    const one = (await call(q('/api/stats/models', K1))).json() as Array<{ kind: string }>;
    expect(one.length).toBeGreaterThan(0);
    expect(one.every((r) => r.kind === K1)).toBe(true);
  });

  test('recommend は推奨または理由つき推奨なしを返す', async () => {
    const { call } = await start();
    const r = (await call(q('/api/stats/recommend', K1))).json();
    expect(r.recommendation.model).toBe('opus');
    expect(r.reason).toBeNull();
    const n = (await call(q('/api/stats/recommend', K2))).json();
    expect(n.recommendation).toBeNull();
    expect(n.reason).toBeTruthy();
  });

  test('API 応答のトークンが input・output・cacheRead・cacheWrite に分かれる', async () => {
    const { call } = await start();
    const rows = (await call(q('/api/stats/models', K1))).json() as Array<{ avgTokens: Record<string, number> }>;
    expect(rows[0].avgTokens).toEqual({ input: 10, output: 2, cacheRead: 300, cacheWrite: 40 });
    const r = (await call(q('/api/stats/recommend', K1))).json();
    expect(r.basis).toBe('tokens');
    expect(r.recommendation.avgTokens.cacheRead).toBe(300);
    expect(r.excluded).toEqual([]);
  });

  test('kind が不正な値のとき 400', async () => {
    const { call } = await start();
    expect((await call('/api/stats/models?kind=nope')).statusCode).toBe(400);
    expect((await call('/api/stats/recommend?kind=nope')).statusCode).toBe(400);
    expect((await call('/api/stats/recommend')).statusCode).toBe(400);
  });

  test('トークンなし・不正な Host/Origin では拒否される', async () => {
    const { call } = await start('secret');
    for (const u of ['/api/stats/models', q('/api/stats/recommend', K1)]) {
      expect((await call(u, { authorization: '' })).statusCode).toBe(401);
      expect((await call(u, { host: 'evil.example' })).statusCode).toBe(403);
    }
  });

  test('MCP の結果が HTTP と同じ', async () => {
    const { app, call } = await start();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;
    const mcp = createMcp({ baseUrl: 'http://127.0.0.1:' + port, token: '' });
    let n = 0;
    const tool = async (name: string, args: Record<string, unknown>) => {
      const res = (await mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: Array<{ text: string }> } };
      return JSON.parse(res.result.content[0].text);
    };
    expect(await tool('stats_models', {})).toEqual((await call('/api/stats/models')).json());
    expect(await tool('stats_models', { kind: K1 })).toEqual((await call(q('/api/stats/models', K1))).json());
    expect(await tool('stats_recommend', { kind: K1 })).toEqual((await call(q('/api/stats/recommend', K1))).json());
  });

  test('GET /api の一覧に 2 つの経路が載る', async () => {
    const { call } = await start();
    const keys = ((await call('/api')).json().routes as Array<{ method: string; path: string }>).map((r) => r.method + ' ' + r.path);
    expect(keys).toContain('GET /api/stats/models');
    expect(keys).toContain('GET /api/stats/recommend');
  });
});

// T8: Agent ごとの直近 5 時間の上限ヒット（最新 resetsAt）
describe('T8: 直近 5 時間の上限ヒット', () => {
  const fx = (n: string) => join(__dirname, 'fixtures', n);
  const at = (iso: string) => Date.parse(iso);

  test('直近 5 時間内にヒットがあれば最新の resetsAt が返る', async () => {
    const { latestFileLimit } = await import('../src/server/tokenUsage');
    const r = await latestFileLimit(fx('limit-hit-one.jsonl'), at('2026-01-01T02:00:00Z'));
    expect(r).toEqual({ hitAt: '2026-01-01T00:12:00.000Z', resetsAt: '2026-01-01T00:15:00.000Z' });
  });

  test('5 時間より前のヒットしか無ければ返さない', async () => {
    const { latestFileLimit } = await import('../src/server/tokenUsage');
    expect(await latestFileLimit(fx('limit-hit-one.jsonl'), at('2026-01-01T05:13:00Z'))).toBeNull();
  });

  test('ヒットが無ければ返さない', async () => {
    const { latestFileLimit } = await import('../src/server/tokenUsage');
    expect(await latestFileLimit(fx('limit-none.jsonl'), at('2026-01-01T01:00:00Z'))).toBeNull();
  });

  test('現在時刻より後のヒットは数えない（現在時刻を注入して判定）', async () => {
    const { latestFileLimit } = await import('../src/server/tokenUsage');
    expect(await latestFileLimit(fx('limit-hit-one.jsonl'), at('2026-01-01T00:10:00Z'))).toBeNull();
  });

  test('Codex など上限情報が取れない Agent は返さない', async () => {
    const { computeRecentLimits } = await import('../src/server/tokenUsage');
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-home-')));
    const wd = realpathSync(mkdtempSync(join(tmpdir(), 'wb-wd-')));
    const dir = join(home, '.claude', 'projects', wd.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 's.jsonl'), '{"timestamp":"2026-01-01T00:12:00Z","rate_limit_info":{"status":"rejected","resetsAt":1767226500}}\nbroken\n');
    const out = await computeRecentLimits({ agentKinds: ['claude', 'codex', 'gemini'], workdirs: [wd], nowMs: at('2026-01-01T01:00:00Z'), homeDir: home });
    expect(Object.keys(out)).toEqual(['claude']);
    expect(out.claude.resetsAt).toBe('2026-01-01T00:15:00.000Z');
  });
});
