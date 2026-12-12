// T3: run group の永続化・並列起動・状態算出
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import type { AgentKind } from '../src/server/config';
import { PtyGroup, spawnPty } from '../src/server/pty';
import { Runs, shortNameFrom } from '../src/server/runs';
import { Workspaces } from '../src/server/workspaces';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const kind = (id: string): AgentKind => ({ id, label: id, command: 'sh', args: ['-c', 'exec cat'], promptMode: 'immediate', installed: true });
const kinds = [kind('fake1'), kind('fake2')];
const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let repo: string;
let agents: Agents;
let wss: Workspaces;
const mk = () => new Runs(repo, wss, agents, kinds);

beforeEach(() => {
  repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'runs-'))), 'repo');
  mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  g(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'init');
  agents = new Agents(60000, undefined, new PtyGroup());
  wss = new Workspaces(repo);
});
afterEach(async () => {
  await agents.stopAll();
});

describe('shortNameFrom', () => {
  test('指示文から英数字とハイフンのみ最大 20 文字', () => {
    const n = shortNameFrom('Fix the login bug!! すぐに直して, please do it now');
    expect(n).toMatch(/^[A-Za-z0-9-]+$/);
    expect(n.length).toBeLessThanOrEqual(20);
    expect(n.length).toBeGreaterThan(0);
  });
  test('英数字が無ければ既定名', () => {
    expect(shortNameFrom('日本語だけ')).toMatch(/^[A-Za-z0-9-]+$/);
  });
});

describe('Runs', () => {
  ptyTest('2 種別で作業場が 2 つでき、ブランチ名と指示の受け渡しが正しい', async () => {
    const r = await mk().create({ instruction: 'hello-run', baseBranch: 'main', shortName: 'try1', kindIds: ['fake1', 'fake2'] });
    expect(r.failures).toEqual([]);
    expect(r.run.items.map((i) => i.branch)).toEqual(['try/try1-fake1', 'try/try1-fake2']);
    const list = await wss.list();
    expect(list.map((w) => w.branch)).toEqual(expect.arrayContaining(['try/try1-fake1', 'try/try1-fake2']));
    await sleep(400);
    for (const it of r.run.items) {
      const s = agents.list(it.workspaceId)[0];
      expect(agents.output(s.id, 4000, true)).toContain('hello-run');
    }
  });

  ptyTest('短い名前未入力なら指示文から生成される', async () => {
    const r = await mk().create({ instruction: 'Add dark mode to the settings page', baseBranch: 'main', kindIds: ['fake1'] });
    expect(r.run.shortName).toBe(shortNameFrom('Add dark mode to the settings page'));
    expect(r.run.items[0].branch).toBe(`try/${r.run.shortName}-fake1`);
  });

  ptyTest('同名ブランチがある種別は連番（-2）で作られ、既存ブランチは変更されない', async () => {
    g(repo, 'branch', 'try/dup-fake1');
    const before = g(repo, 'rev-parse', 'try/dup-fake1');
    const r = await mk().create({ instruction: 'x', baseBranch: 'main', shortName: 'dup', kindIds: ['fake1', 'fake2'] });
    expect(r.failures).toEqual([]);
    expect(r.run.items.map((i) => i.branch)).toEqual(['try/dup-fake1-2', 'try/dup-fake2']);
    expect(g(repo, 'rev-parse', 'try/dup-fake1')).toBe(before);
    expect((await wss.list()).some((w) => w.branch === 'try/dup-fake2')).toBe(true);
  });

  ptyTest('run group は再読み込み後も残る', async () => {
    const r = await mk().create({ instruction: 'persist', baseBranch: 'main', shortName: 'p', kindIds: ['fake1'] });
    const again = mk();
    expect((await again.list()).map((x) => x.id)).toEqual([r.run.id]);
    expect(await again.get(r.run.id)).toEqual(r.run);
  });

  ptyTest('状態・経過時間・変更数・差分行数は作業場の現状から算出される', async () => {
    const runs = mk();
    const { run } = await runs.create({ instruction: 'st', baseBranch: 'main', shortName: 's', kindIds: ['fake1'] });
    const ws = await wss.get(run.items[0].workspaceId);
    let st = await runs.status(run.id);
    expect(st.items[0].state).toBe('running');
    expect(st.items[0].changedFiles).toBe(0);
    expect(st.items[0].elapsedMs).toBeGreaterThanOrEqual(0);
    writeFileSync(join(ws.path, 'a.txt'), 'a\nb\nc\n');
    writeFileSync(join(ws.path, 'new.txt'), 'n\n');
    st = await runs.status(run.id);
    expect(st.items[0].changedFiles).toBe(2);
    expect(st.items[0].diffLines).toBe(3);
    const sid = agents.list(ws.id)[0].id;
    agents.stop(sid);
    await agents.wait(sid, 'exited', 5000);
    expect((await runs.status(run.id)).items[0].state).toBe('exited');
  });

  test('存在しない run は 404', async () => {
    await expect(mk().get('nope')).rejects.toMatchObject({ status: 404 });
  });
});
