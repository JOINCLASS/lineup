// FR-1/FR-2/FR-3: タスク作成時の author と installId の保存
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskManager } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { getInstallId } from '../src/server/installId';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const made: Agents[] = [];
afterEach(async () => {
  while (made.length) await made.pop()!.stopAll();
});

const fake = () => ({ id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate', installed: true }) as never;
const EMAIL = 'someone@example.com';

function setup(gitUser: boolean) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-ta-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  if (gitUser) {
    sh(repo, 'config', 'user.name', 'Alice');
    sh(repo, 'config', 'user.email', EMAIL);
  }
  const agents = new Agents(60_000);
  made.push(agents);
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 2, verifyCommands: [], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
  const dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tac-')));
  const cfgDir = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-taci-'))), 'cfg');
  const store = new TaskStore(repo, dataDir);
  const tm = new TaskManager({ repo, workspaces: new Workspaces(repo), agents, store, kinds: () => [fake()], config: () => cfg, installIdDir: cfgDir, gitEnv: gitUser ? undefined : { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
  return { tm, dataDir, cfgDir };
}
const input = { title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' };

function allText(dir: string): string {
  let out = '';
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    out += statSync(p).isDirectory() ? allText(p) : readFileSync(p, 'utf8');
  }
  return out;
}

describe('タスク作成時の author / installId', () => {
  ptyTest('git 設定ありなら author { name, emailHash } が付き、メール本体は保存されない', async () => {
    const { tm, dataDir } = setup(true);
    const t = await tm.create(input);
    expect(t.author).toEqual({ name: 'Alice', emailHash: createHash('sha256').update(EMAIL).digest('hex').slice(0, 16) });
    expect(allText(dataDir)).not.toContain(EMAIL);
    expect(allText(dataDir)).toContain(t.author!.emailHash);
  });
  ptyTest('git 設定なしなら author が省かれる', async () => {
    const { tm } = setup(false);
    const t = await tm.create(input);
    expect('author' in t).toBe(false);
  });
  ptyTest('新規タスクに installId が付き、毎回同じ値', async () => {
    const { tm, cfgDir } = setup(true);
    const a = await tm.create(input);
    const b = await tm.create(input);
    expect(a.installId).toBe(getInstallId(cfgDir));
    expect(b.installId).toBe(a.installId);
  });
});

describe('旧データ', () => {
  test('author・installId なしの保存データを従来どおり読める', () => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tal-')));
    const dataDir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-talc-')));
    const store = new TaskStore(repo, dataDir);
    const old = { id: 'old1', title: 'x', prompt: 'p', kind: '調査', agentKind: 'claude', model: '', baseBranch: 'main', workspaceId: 'w', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } as never;
    store.save(old);
    const got = new TaskStore(repo, dataDir).list();
    expect(got).toHaveLength(1);
    expect(got[0].author).toBeUndefined();
    expect(got[0].installId).toBeUndefined();
  });
});
