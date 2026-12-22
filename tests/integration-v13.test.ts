// T3: 第5版P2 の主要な流れ（記録の取り込み → 完了 → metrics → /api/stats → 上限の知らせの API）を、実サーバの本物の配線で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../src/server/start';
import { claudeProjectDirName } from '../src/server/tokenUsage';

const TOKEN = 'integration-v13-token-0123456789';
const price = { input: 10, output: 20, currency: 'USD' };

describe('integration v13: 記録の取り込み → 完了 → 定額の指標 → 上限の知らせ', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let resetsAtSec: number;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevHome = process.env.HOME;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${server.url}${path.slice(1)}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const api = async (method: string, path: string, body?: unknown) => (await call(method, path, body)).json() as Promise<any>;
  const claudeDir = (p: string) => {
    const dir = join(tmp, 'home', '.claude', 'projects', claudeProjectDirName(realpathSync(p)));
    mkdirSync(dir, { recursive: true });
    return dir;
  };
  const line = (o: unknown) => JSON.stringify(o) + '\n';

  async function runTask(title: string, model: string, limit: boolean): Promise<{ id: string }> {
    const t = await api('POST', '/api/tasks', { title, prompt: 'p-' + title, kind: '調査', agentKind: 'claude', model, baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    const wsPath = ws.find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(wsPath, `f-${title}.txt`), 'x\n');
    const usage = { timestamp: new Date().toISOString(), message: { usage: { input_tokens: 1_000_000, output_tokens: 500_000, cache_read_input_tokens: 1_000_000 } } };
    const hit = { timestamp: new Date().toISOString(), rate_limit_info: { status: 'rejected', resetsAt: resetsAtSec } };
    writeFileSync(join(claudeDir(wsPath), `${t.sessionId}.jsonl`), line(usage) + (limit ? line(hit) : ''));
    if (limit) writeFileSync(join(claudeDir(repo), 'repo.jsonl'), line(hit));
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const v = await call('POST', `/api/tasks/${t.id}/verify`);
    if (!v.ok) throw new Error(await v.text());
    const done = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    if (!done.ok) throw new Error(await done.text());
    return t;
  }

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it-v13-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 'Alice');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({
        agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }],
        verifyCommands: ['true'],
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
    resetsAtSec = Math.floor(Date.now() / 1000) + 3600;
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    await Promise.all([runTask('sub', 'sub-m', true), runTask('api', 'api-m', false)]);
  }, 120_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('rejected と resetsAt の記録で完了すると metrics に limitHits と limitWaitMs が入る', async () => {
    const tasks = (await api('GET', '/api/tasks')) as Array<{ model: string; metrics?: { limitHits?: number; limitWaitMs?: number } }>;
    const sub = tasks.find((t) => t.model === 'sub-m')!;
    expect(sub.metrics?.limitHits).toBe(1);
    expect(sub.metrics?.limitWaitMs).toBeGreaterThan(0);
    const apiT = tasks.find((t) => t.model === 'api-m')!;
    expect(apiT.metrics?.limitHits ?? 0).toBe(0);
  });

  it('/api/stats/models の定額の行に limitHits・重み付きトークン・作業時間が反映される', async () => {
    const rows = (await api('GET', '/api/stats/models')) as any[];
    const sub = rows.find((r) => r.model === 'sub-m');
    expect(sub.billing).toBe('subscription');
    expect(sub.limitHits).toBe(1);
    expect(sub.passCount).toBe(1);
    // 1M + 0.5M + 1M × 0.1
    expect(sub.weightedTokensPerPass).toBeCloseTo(1_600_000, 0);
    expect(sub.workMsPerPass).toBeGreaterThan(0);
  });

  it('上限の知らせの API が直近5時間の resetsAt を返す', async () => {
    const s = await api('GET', '/api/agents/status');
    expect(s.recentLimits.claude.resetsAt).toBe(new Date(resetsAtSec * 1000).toISOString());
    expect(Date.parse(s.recentLimits.claude.hitAt)).toBeLessThanOrEqual(Date.now());
  });

  it('上限に当たっていない Agent では知らせの API が空を返す', async () => {
    const s = await api('GET', '/api/agents/status');
    expect(Object.keys(s.recentLimits)).toEqual(['claude']);
    expect(s.recentLimits.gemini).toBeUndefined();
    expect(s.recentLimits.codex).toBeUndefined();
  });

  it('API の Agent の費用の合計に定額の API 換算が混ざらない', async () => {
    const rows = (await api('GET', '/api/stats/models')) as any[];
    const sub = rows.find((r) => r.model === 'sub-m');
    const apiRow = rows.find((r) => r.model === 'api-m');
    expect(sub.totalCost).toBeNull();
    expect(sub.apiEquivalentCost?.amount).toBeGreaterThan(0);
    expect(apiRow.totalCost?.amount).toBeGreaterThan(0);
    expect(rows[0].overall.totalCost).toEqual(apiRow.totalCost);
  });
});
