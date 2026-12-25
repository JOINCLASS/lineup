// T2: workbench.config.json が無い初回起動状態で、Claude・Codex・Gemini の擬似 Agent を 1 回ずつ動かすと、費用が数字（既定単価）で出る
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app';
import { spawnPty } from '../../src/server/pty';
import { claudeProjectDirName } from '../../src/server/tokenUsage';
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

type Kind = 'claude' | 'codex' | 'gemini';
const CASES: Array<{ kind: Kind; model: string; input: number; output: number; expected: number }> = [
  { kind: 'claude', model: 'sonnet', input: 1_000_000, output: 100_000, expected: 3 + 1.5 }, // 3 / 15 USD
  { kind: 'codex', model: 'gpt-5', input: 1_000_000, output: 100_000, expected: 1.25 + 1 }, // 1.25 / 10 USD
  { kind: 'gemini', model: 'gemini-2.5-flash', input: 1_000_000, output: 100_000, expected: 0.3 + 0.25 }, // 0.3 / 2.5 USD
];

describe.skipIf(!ptyAvailable)('e2e: 設定なしでも既定単価で費用が数字になる', () => {
  let base: string;
  let home: string;
  let bin: string;
  let repo: string;
  let storeDir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const oldHome = process.env.HOME;
  const oldPath = process.env.PATH;
  const oldCfg = process.env.WORKBENCH_CONFIG_DIR;

  const json = async (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    (await app.inject({ method, url, payload: payload as never })).json();

  beforeAll(async () => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-defcost-')));
    home = join(base, 'home');
    bin = join(base, 'bin');
    repo = join(base, 'repo');
    storeDir = join(base, 'store');
    for (const d of [home, bin, repo, storeDir, join(base, 'cfg')]) mkdirSync(d, { recursive: true });
    // 擬似 Agent: 本物の claude・codex・gemini は起動しない。PATH の先頭に標準入力を読むだけのスクリプトを置く
    for (const k of ['claude', 'codex', 'gemini']) {
      writeFileSync(join(bin, k), '#!/bin/sh\nexec cat\n');
      chmodSync(join(bin, k), 0o755);
    }
    process.env.HOME = home;
    process.env.PATH = `${bin}:${oldPath ?? ''}`;
    process.env.WORKBENCH_CONFIG_DIR = join(base, 'cfg');
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hello\n'); // workbench.config.json は置かない
    git('add', '.');
    git('commit', '-m', 'init');
    app = withDefaults(await buildApp({ repo, taskStoreDir: storeDir }));
  }, 60_000);

  afterAll(async () => {
    await app?.close().catch(() => undefined);
    process.env.HOME = oldHome;
    process.env.PATH = oldPath;
    if (oldCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = oldCfg;
    if (base) rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  function writeUsage(kind: Kind, wsPath: string, startMs: number, input: number, output: number, model: string, sessionId?: string) {
    const ts = new Date(startMs).toISOString();
    if (kind === 'claude') {
      const dir = join(home, '.claude', 'projects', claudeProjectDirName(wsPath));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${sessionId}.jsonl`), JSON.stringify({ timestamp: ts, message: { model: `claude-${model}-4-5`, usage: { input_tokens: input, output_tokens: output } } }) + '\n');
    } else if (kind === 'codex') {
      const dir = join(home, '.codex', 'sessions', '2026', '12', '25');
      mkdirSync(dir, { recursive: true });
      const rows = [
        { type: 'session_meta', timestamp: ts, payload: { cwd: wsPath } },
        { type: 'turn_context', timestamp: ts, payload: { cwd: wsPath, model } },
        { type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: input, output_tokens: output } } } },
      ];
      writeFileSync(join(dir, 'task.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n'));
    } else {
      const dir = join(home, '.gemini', 'tmp', createHash('sha256').update(wsPath).digest('hex'), 'chats');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'task.json'), JSON.stringify({ startTime: ts, messages: [{ timestamp: ts, model, tokens: { input, output, cached: 0 } }] }));
    }
  }

  for (const c of CASES) {
    ptyTest(`${c.kind}（${c.model}）: 一覧と詳細の費用が既定単価の数字で、由来が default`, async () => {
      const t = await json('POST', '/api/tasks', { title: `T ${c.kind}`, prompt: 'do', kind: '調査', agentKind: c.kind, model: c.model, baseBranch: 'main' });
      expect(t.id, JSON.stringify(t)).toBeTruthy();
      const ws = (await json('GET', '/api/workspaces')).find((w: { id: string }) => w.id === t.workspaceId);
      const started = (await json('GET', `/api/workspaces/${t.workspaceId}/agents`))[0].startedAt as number;
      writeUsage(c.kind, ws.path, started + 1, c.input, c.output, c.model, (await json('GET', `/api/tasks/${t.id}`)).sessionId);
      const listed = (await json('GET', '/api/tasks')).find((x: { id: string }) => x.id === t.id);
      expect(listed.billing).toBe('api');
      expect(listed.costSource).toBe('default');
      expect(listed.cost.currency).toBe('USD');
      expect(listed.cost.amount).toBeCloseTo(c.expected, 6);
      const d = await json('GET', `/api/tasks/${t.id}`);
      expect(d.cost.amount).toBeCloseTo(c.expected, 6);
      await stopTaskAgents((m, u, b) => app.inject({ method: m, url: u, payload: b as never }) as never, t.workspaceId);
    }, 60_000);
  }

  ptyTest('単価が既定にも無いモデルは費用を出さず、由来が unknown になる', async () => {
    const t = await json('POST', '/api/tasks', { title: 'T mystery', prompt: 'do', kind: '調査', agentKind: 'codex', model: 'mystery-1', baseBranch: 'main' });
    if (!t.id) return; // 設定に無いモデルの作成が拒否される構成ではここで終える（拒否自体は別のテストの範囲）
    const listed = (await json('GET', '/api/tasks')).find((x: { id: string }) => x.id === t.id);
    expect(listed.billing).toBe('unknown');
    expect(listed.cost ?? null).toBeNull();
    expect(listed.costSource).toBe('unknown');
  }, 60_000);
});
