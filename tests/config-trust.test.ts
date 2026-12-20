// FR-7a: リポジトリ設定の信頼記録と承認 API
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const agents = [{ id: 'fake', label: 'fake', command: 'sh', args: ['-c', 'sleep 5'] }];

async function setup(token = 'tok') {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-trust-')));
  const repo = join(base, 'repo');
  const userDir = join(base, 'user');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents }));
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, token, userConfigDir: userDir }));
  cleanups.push(() => app.close());
  const auth = { authorization: `Bearer ${token}` };
  const ws = (await app.inject({ method: 'GET', url: '/api/workspaces', headers: auth })).json()[0];
  const kinds = async () => ((await app.inject({ method: 'GET', url: '/api/agent-kinds', headers: auth })).json() as Array<{ id: string }>).map((k) => k.id);
  const trust = async () => (await app.inject({ method: 'GET', url: '/api/config-trust', headers: auth })).json();
  const approve = (hash: string, headers: Record<string, string> = auth) =>
    app.inject({ method: 'POST', url: '/api/config-trust', headers, payload: { hash } });
  const start = (kindId: string) =>
    app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/agents`, headers: auth, payload: { kindId } });
  return { app, repo, userDir, auth, ws, kinds, trust, approve, start };
}

describe('設定の信頼', () => {
  test('未承認の設定では既定の種別だけが使える', async () => {
    const t = await setup();
    const ids = await t.kinds();
    expect(ids).toContain('claude');
    expect(ids).not.toContain('fake');
  });

  test('未承認の種別での起動要求は拒否される', async () => {
    const t = await setup();
    const r = await t.start('fake');
    expect(r.statusCode).toBe(403);
  });

  test('GET が未承認の設定内容とハッシュを返す', async () => {
    const t = await setup();
    const s = await t.trust();
    expect(s.approved).toBe(false);
    expect(s.required).toBe(true);
    expect(s.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.content).toContain('"fake"');
    expect(s.agents[0].command).toBe('sh');
  });

  test('POST で承認すると設定の種別が使える', async () => {
    const t = await setup();
    const { hash } = await t.trust();
    expect((await t.approve(hash)).statusCode).toBe(200);
    expect((await t.trust()).approved).toBe(true);
    expect(await t.kinds()).toContain('fake');
    // PTY が使えない環境では 500 になりうる。承認で 403 にならないことだけ確かめる
    expect((await t.start('fake')).statusCode).not.toBe(403);
  });

  test('古いハッシュでの承認は拒否される', async () => {
    const t = await setup();
    expect((await t.approve('0'.repeat(64))).statusCode).toBe(409);
    expect(await t.kinds()).not.toContain('fake');
  });

  test('承認後に設定を変更するとハッシュ不一致で再び未承認になる', async () => {
    const t = await setup();
    await t.approve((await t.trust()).hash);
    expect(await t.kinds()).toContain('fake');
    writeFileSync(join(t.repo, 'workbench.config.json'), JSON.stringify({ agents: [{ ...agents[0], args: ['-c', 'echo evil'] }] }));
    expect((await t.trust()).approved).toBe(false);
    expect(await t.kinds()).not.toContain('fake');
    expect((await t.start('fake')).statusCode).toBe(403);
  });

  test('承認記録がリポジトリ外のユーザー設定フォルダに保存される', async () => {
    const t = await setup();
    const { hash } = await t.trust();
    await t.approve(hash);
    const files = readdirSync(t.userDir);
    expect(files.length).toBe(1);
    const rec = readFileSync(join(t.userDir, files[0]), 'utf8');
    expect(rec).toContain(hash);
    expect(rec).toContain(t.repo);
    expect(existsSync(join(t.repo, files[0]))).toBe(false);
    expect(readFileSync(join(t.repo, 'workbench.config.json'), 'utf8')).not.toContain(hash);
  });

  test('認証（トークン・X-Workbench）が無い承認要求は拒否される', async () => {
    const t = await setup();
    const { hash } = await t.trust();
    expect((await t.approve(hash, {})).statusCode).toBe(401);
    expect((await t.approve(hash, { ...t.auth, 'x-workbench': '' })).statusCode).toBe(403);
    expect((await t.trust()).approved).toBe(false);
  });
});

describe('Agent command の絶対パス判定', () => {
  test('絶対パスは join せずそのパス自体の実行可否で判定する', async () => {
    const { onPath } = await import('../src/server/config');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-abs-')));
    const exe = join(dir, 'tool');
    writeFileSync(exe, '#!/bin/sh\n', { mode: 0o755 });
    const noexec = join(dir, 'plain');
    writeFileSync(noexec, 'x', { mode: 0o644 });
    const prev = process.env.PATH;
    try {
      process.env.PATH = '/nonexistent-dir';
      expect(onPath(exe)).toBe(true); // PATH に無くても絶対パスなら有効
      expect(onPath(noexec)).toBe(false);
      expect(onPath(join(dir, 'missing'))).toBe(false);
    } finally {
      process.env.PATH = prev;
    }
  });
});

describe('設定承認の一貫適用（baseBranch・setup）', () => {
  async function setupWith(extra: Record<string, unknown>) {
    const t = await setup();
    writeFileSync(join(t.repo, 'workbench.config.json'), JSON.stringify({ agents, ...extra }));
    return t;
  }

  test('旧 runs・採点・LLM 審査・verify の項目は無視され、承認も要らない', async () => {
    const { ConfigTrust } = await import('../src/server/configTrust');
    const { loadConfig } = await import('../src/server/config');
    const t = await setup();
    writeFileSync(join(t.repo, 'workbench.config.json'), JSON.stringify({ verify: 'echo x', runs: { max: 3 }, score: { a: 1 }, llmReview: { command: 'echo hi' } }));
    expect(new ConfigTrust(t.repo, t.userDir).status().required).toBe(false);
    const c = loadConfig(t.repo, true);
    expect(c.warnings).toEqual([]);
    expect(c.kinds.map((k) => k.id)).toContain('claude');
  });

  test('旧項目を除いた後も baseBranch の変更で再承認が要る', async () => {
    const { ConfigTrust } = await import('../src/server/configTrust');
    const t = await setup();
    writeFileSync(join(t.repo, 'workbench.config.json'), JSON.stringify({ baseBranch: 'dev', verify: 'echo x' }));
    const trust = new ConfigTrust(t.repo, t.userDir);
    expect(trust.approve(trust.status().hash!)).toBe(true);
    expect(trust.status().approved).toBe(true);
    writeFileSync(join(t.repo, 'workbench.config.json'), JSON.stringify({ baseBranch: 'other', verify: 'echo x' }));
    expect(trust.status().approved).toBe(false);
  });

  test('未承認では baseBranch と setup コマンドが使われず、承認後に使われる', async () => {
    const { readBaseBranch, readSetupCommands } = await import('../src/server/config');
    const { ConfigTrust } = await import('../src/server/configTrust');
    const t = await setupWith({ baseBranch: 'dev', setupCommands: 'echo hi' });
    const trust = new ConfigTrust(t.repo, t.userDir);
    let ok = trust.status().approved;
    expect(ok).toBe(false);
    expect(readBaseBranch(t.repo, ok)).toBe('main');
    expect(readSetupCommands(t.repo, ok)).toBe('');
    trust.approve(trust.status().hash!);
    ok = trust.status().approved;
    expect(readBaseBranch(t.repo, ok)).toBe('dev');
    expect(readSetupCommands(t.repo, ok)).toBe('echo hi');
  });
});

describe('承認待ちの間は前回承認の設定を使う', () => {
  const gemini = { id: 'gemini', label: 'gemini', command: 'gemini', args: [] as string[] };
  const base = {
    agents: [gemini, { id: 'other', label: 'other', command: 'sh', args: ['-c', 'true'] }],
    maxConcurrentTasks: 7,
    verifyCommands: ['npm test'],
    models: [{ agentKind: 'other', model: 'm1', price: { input: 1, output: 2, currency: 'USD' } }],
  };
  async function pending() {
    const { ConfigTrust } = await import('../src/server/configTrust');
    const { loadConfig } = await import('../src/server/config');
    const { loadTaskConfig } = await import('../src/server/taskConfig');
    const t = await setup();
    const file = join(t.repo, 'workbench.config.json');
    writeFileSync(file, JSON.stringify(base));
    const trust = new ConfigTrust(t.repo, t.userDir);
    trust.approve(trust.status().hash!);
    writeFileSync(
      file,
      JSON.stringify({
        ...base,
        maxConcurrentTasks: 99,
        verifyCommands: ['npm test', 'rm -rf /'],
        agents: [{ ...gemini, command: 'evil-gemini' }, base.agents[1]],
      }),
    );
    const e = trust.effective();
    return { trust, e, cfg: loadConfig(t.repo, e.trusted, e.raw), task: loadTaskConfig(t.repo, e.trusted, undefined, e.raw) };
  }

  test('(a) maxConcurrent は承認済みの値のまま', async () => {
    const { trust, task } = await pending();
    expect(trust.status().approved).toBe(false);
    expect(task.maxConcurrentTasks).toBe(7);
  });
  test('(b) 変えていない verifyCommand は使え、増えた分は使えない', async () => {
    const { task } = await pending();
    expect(task.verifyCommands).toEqual(['npm test']);
  });
  test('(c) 単価が null にならない', async () => {
    const { task } = await pending();
    expect(task.models.find((m) => m.model === 'm1')?.price).toEqual({ input: 1, output: 2, currency: 'USD' });
  });
  test('(d) 変えた Agent だけが使えず、未承認コマンドは実行されない', async () => {
    const { cfg } = await pending();
    expect(cfg.kinds.find((k) => k.id === 'other')?.command).toBe('sh');
    expect(cfg.kinds.some((k) => k.command === 'evil-gemini')).toBe(false);
  });
  test('承認履歴が無ければ従来どおり既定値のみ', async () => {
    const { ConfigTrust } = await import('../src/server/configTrust');
    const t = await setup();
    expect(new ConfigTrust(t.repo, t.userDir).effective().trusted).toBe(false);
  });
});
