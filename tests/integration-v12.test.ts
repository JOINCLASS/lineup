// T9: 第5版O の主要な流れ（作成 → 完了 → 書き出し → Settings › Agents）を、実サーバの本物の配線で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../src/server/start';
import { aggregateStats } from '../src/server/statsAggregate';
import { claudeProjectDirName } from '../src/server/tokenUsage';
import { AgentsView } from '../src/web/components/AgentsView';
import type { Task } from '../src/shared/task';

const TOKEN = 'integration-v12-token-0123456789';
const EMAIL = 't@example.com';
const price = { input: 10, output: 20, currency: 'USD' };

describe('integration v12: 作成 → 完了 → 書き出し → Settings › Agents', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevHome = process.env.HOME;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const call = (method: string, path: string, body?: unknown, auth = true) =>
    fetch(`${server.url}${path.slice(1)}`, { method, headers: auth ? headers : { 'x-workbench': '1' }, body: body ? JSON.stringify(body) : undefined });
  const api = async (method: string, path: string, body?: unknown) => (await call(method, path, body)).json() as Promise<any>;
  const exportRows = async (qs = '') => {
    const r = await call('GET', '/api/stats/export' + qs);
    return { res: r, text: await r.clone().text(), rows: (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  };

  async function runTask(title: string, model: string): Promise<{ id: string }> {
    const t = await api('POST', '/api/tasks', { title, prompt: 'SECRET-PROMPT-' + title, kind: '調査', agentKind: 'claude', model, baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    const wsPath = ws.find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(wsPath, `secret-file-${title}.txt`), 'x\n');
    // Claude Code のトークン記録（HOME 配下）を置く。時刻は作成後〜完了前
    const dir = join(tmp, 'home', '.claude', 'projects', claudeProjectDirName(realpathSync(wsPath)));
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${t.sessionId}.jsonl`, JSON.stringify({ timestamp: new Date().toISOString(), message: { usage: { input_tokens: 1_000_000, output_tokens: 500_000 } } }) + '\n');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const done = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    if (!done.ok) throw new Error(await done.text());
    return t;
  }

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it-v12-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', EMAIL);
    git('config', 'user.name', 'Alice');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({
        agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }],
        models: [
          { agentKind: 'claude', model: 'sub-m', billing: 'subscription', plan: 'Team', price },
          { agentKind: 'claude', model: 'api-m', billing: 'api', price },
        ],
      }),
    );
    git('add', '.');
    git('commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    process.env.HOME = join(tmp, 'home');
    mkdirSync(process.env.HOME, { recursive: true });
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    await runTask('SECRET-TITLE-sub', 'sub-m');
    await runTask('SECRET-TITLE-api', 'api-m');
  }, 120_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('git 設定ありで作成すると author と installId が付き、完了後に export へ現れる', async () => {
    const { rows } = await exportRows();
    expect(rows).toHaveLength(2);
    const installId = readFileSync(join(tmp, 'user', 'install-id'), 'utf8').trim().match(/[0-9a-f-]{36}/)?.[0];
    for (const r of rows) {
      expect(r.schemaVersion).toBe(1);
      expect(r.author.name).toBe('Alice');
      expect(r.author.emailHash).toMatch(/^[0-9a-f]{16}$/);
      expect(r.installId).toBe(installId);
    }
  });

  it('定額 Agent は cost が null で apiEquivalentCost・billing・plan が出る', async () => {
    const r = (await exportRows()).rows.find((x) => x.model === 'sub-m');
    expect(r.cost).toBeNull();
    expect(r.billing).toBe('subscription');
    expect(r.plan).toBe('Team');
    expect(r.apiEquivalentCost).toEqual({ amount: 20, currency: 'USD' });
  });

  it('api Agent は cost が入る', async () => {
    const r = (await exportRows()).rows.find((x) => x.model === 'api-m');
    expect(r.billing).toBe('api');
    expect(r.cost).toEqual({ amount: 20, currency: 'USD' });
  });

  it('出力に title・prompt・ファイル名・パス・メールアドレスが現れない', async () => {
    const { text } = await exportRows();
    for (const s of ['SECRET-PROMPT', 'SECRET-TITLE', 'secret-file-',repo, tmp, EMAIL, 'example.com']) expect(text).not.toContain(s);
  });

  it('from・to の絞り込みとトークンなし 401 が効く', async () => {
    expect((await exportRows('?from=2000-01-01&to=2000-12-31')).rows).toHaveLength(0);
    expect((await exportRows('?from=2000-01-01')).rows).toHaveLength(2);
    expect((await call('GET', '/api/stats/export', undefined, false)).status).toBe(401);
  });

  it('旧データ・旧設定を混ぜても Stats の値が変わらない', async () => {
    const mk = (extra: Record<string, unknown>): Task =>
      ({
        id: 'x' + Math.random(), title: 't', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'm', baseBranch: 'main', workspaceId: 'w', status: 'completed',
        createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra,
        metrics: { durationMs: 1000, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: { amount: 1, currency: 'USD' } },
      }) as unknown as Task;
    const old = [mk({}), mk({}), mk({})];
    const mixed = [mk({ author: { name: 'A', emailHash: 'h' }, installId: 'i' }), mk({}), mk({ installId: 'i' })];
    expect(aggregateStats(mixed, 3)).toEqual(aggregateStats(old, 3));
    expect((await call('GET', '/api/stats/models')).status).toBe(200);
  });

  it('Settings › Agents に billing と plan が表示される（未ログインでも描画できる）', async () => {
    const opts = await api('GET', '/api/task-options');
    const html = renderToStaticMarkup(
      createElement(AgentsView, { agents: [{ id: 'claude', label: 'claude', command: 'claude', status: 'available', statusLabel: '使える', path: '/bin/claude', version: '1' } as never], models: opts.models, onRescan() {}, onCopy() {}, onRun() {} }),
    );
    expect(html).toContain('subscription');
    expect(html).toContain('Team');
  });
});
