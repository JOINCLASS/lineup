// T4: 採用（commit → merge → 片付け）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, promises as fs, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { adopt } from '../src/server/adopt';
import { Agents } from '../src/server/agents';
import type { AgentKind } from '../src/server/config';
import { Runs } from '../src/server/runs';
import { resolveBaseBranch, Workspaces } from '../src/server/workspaces';

// 採用の検証に PTY は不要なので、起動・停止だけ記録する擬似 Agents を使う
const stopped: string[] = [];
const agents = {
  start: () => ({ id: 's', startedAt: Date.now() }),
  list: (ws?: string) => (ws ? [{ id: `s-${ws}` }] : []),
  stop: (id: string) => void stopped.push(id),
} as unknown as Agents;

const ptyTest = test; // PTY 非依存（上記の擬似 Agents）なので常に実行する
const kind =(id: string): AgentKind => ({ id, label: id, command: 'sh', args: ['-c', 'exec cat'], promptMode: 'immediate', installed: true });
const kinds = [kind('fake1'), kind('fake2')];
const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

let repo: string;
let wss: Workspaces;
let runs: Runs;
const deps = () => ({ runs, workspaces: wss, agents });

beforeEach(() => {
  repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'adopt-'))), 'repo');
  mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  g(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'init');
  wss = new Workspaces(repo);
  runs = new Runs(repo, wss, agents, kinds);
});
afterEach(() => {
  stopped.length = 0;
});

async function setup() {
  const { run } = await runs.create({ instruction: 'x', baseBranch: 'main', shortName: 'ad', kindIds: ['fake1', 'fake2'] });
  const [a, b] = await Promise.all(run.items.map((i) => wss.get(i.workspaceId)));
  return { run, a, b };
}
const branches = async () => (await wss.list()).map((w) => w.branch);

describe('adopt', () => {
  ptyTest('未コミット変更が commit され、ff で元ブランチに取り込まれる', async () => {
    const { run, a } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    const before = Number(g(repo, 'rev-list', '--count', 'main'));
    const r = await adopt(deps(), run.id, { workspaceId: a.id });
    expect(r).toMatchObject({ mode: 'ff', committed: true });
    expect(readFileSync(join(repo, 'new.txt'), 'utf8')).toBe('n\n');
    expect(Number(g(repo, 'rev-list', '--count', 'main'))).toBe(before + 1);
    expect(g(a.path, 'status', '--porcelain')).toBe('');
  });

  ptyTest('ff 不可なら merge commit になる', async () => {
    const { run, a } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    writeFileSync(join(repo, 'other.txt'), 'o\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'main moves');
    const r = await adopt(deps(), run.id, { workspaceId: a.id });
    expect(r.mode).toBe('merge');
    expect(g(repo, 'rev-list', '--parents', '-n', '1', 'main').trim().split(' ')).toHaveLength(3);
    expect(readFileSync(join(repo, 'new.txt'), 'utf8')).toBe('n\n');
  });

  ptyTest('片付けを選ぶと残りの作業場が削除される', async () => {
    const { run, a, b } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    const r = await adopt(deps(), run.id, { workspaceId: a.id, cleanup: true });
    expect(r.removed).toEqual([b.id]);
    expect(stopped).toEqual([`s-${b.id}`]);
    const bs = await branches();
    expect(bs).toContain(a.branch);
    expect(bs).not.toContain(b.branch);
  });

  ptyTest('片付けを選ばなければ残りの作業場が残る', async () => {
    const { run, a, b } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    await adopt(deps(), run.id, { workspaceId: a.id });
    expect(await branches()).toEqual(expect.arrayContaining([a.branch, b.branch]));
  });

  ptyTest('衝突時は中止されエラーが返り、他の作業場は削除されない', async () => {
    const { run, a, b } = await setup();
    writeFileSync(join(a.path, 'a.txt'), 'from-ws\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    g(repo, 'commit', '-qam', 'main edit');
    await expect(adopt(deps(), run.id, { workspaceId: a.id, cleanup: true })).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('a.txt'),
    });
    expect(g(repo, 'status', '--porcelain')).toBe('');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('from-main\n');
    expect(await branches()).toEqual(expect.arrayContaining([a.branch, b.branch]));
    expect((await runs.get(run.id)).adopted).toBeUndefined();
  });

  ptyTest('採用済みグループの再採用は拒否される', async () => {
    const { run, a, b } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    await adopt(deps(), run.id, { workspaceId: a.id });
    await expect(adopt(deps(), run.id, { workspaceId: b.id })).rejects.toMatchObject({ status: 409 });
    expect((await runs.get(run.id)).adopted?.workspaceId).toBe(a.id);
  });

  ptyTest('採用印が保存され、再採用で置き換わる。印の無い既存データも読める', async () => {
    const { run, a, b } = await setup();
    expect((await runs.get(run.id)).adopted).toBeUndefined();
    await runs.setAdopted(run.id, a.id);
    expect((await runs.get(run.id)).adopted?.workspaceId).toBe(a.id);
    await runs.setAdopted(run.id, b.id);
    const again = new Runs(repo, wss, agents, kinds);
    expect((await again.get(run.id)).adopted?.workspaceId).toBe(b.id);
    await expect(runs.setAdopted(run.id, 'nope')).rejects.toMatchObject({ status: 400 });
  });

  ptyTest('3候補の同時採用で成功1件・残り2件が理由つき409、メインはきれい', async () => {
    const { run } = await runs.create({ instruction: 'x', baseBranch: 'main', shortName: 'c3', agents: [{ kind: 'fake1', count: 3 }] });
    const wsl = await Promise.all(run.items.map((i) => wss.get(i.workspaceId)));
    wsl.forEach((w, n) => writeFileSync(join(w.path, `f${n}.txt`), 'x\n'));
    const rs = await Promise.allSettled(wsl.map((w) => adopt(deps(), run.id, { workspaceId: w.id })));
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const bad = rs.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(bad).toHaveLength(2);
    for (const b of bad) expect(b.reason).toMatchObject({ status: 409, reason: expect.any(String) });
    expect(g(repo, 'status', '--porcelain')).toBe('');
  });

  ptyTest('メイン作業場が汚れている（未追跡含む）と409で、予約は戻る', async () => {
    const { run, a } = await setup();
    writeFileSync(join(a.path, 'new.txt'), 'n\n');
    writeFileSync(join(repo, 'untracked.txt'), 'u\n');
    await expect(adopt(deps(), run.id, { workspaceId: a.id })).rejects.toMatchObject({ status: 409, reason: expect.any(String) });
    const r = await runs.get(run.id);
    expect(r.adopted).toBeUndefined();
    expect(r.adopting).toBeUndefined();
    await fs.rm(join(repo, 'untracked.txt'));
    await expect(adopt(deps(), run.id, { workspaceId: a.id })).resolves.toMatchObject({ committed: true });
  });

  ptyTest('merge 失敗後に予約が戻り再採用でき、stage や未追跡が残らない', async () => {
    const { run, a } = await setup();
    writeFileSync(join(a.path, 'a.txt'), 'from-ws\n');
    writeFileSync(join(a.path, 'extra.txt'), 'e\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    g(repo, 'commit', '-qam', 'main edit');
    await expect(adopt(deps(), run.id, { workspaceId: a.id })).rejects.toMatchObject({ status: 409 });
    expect(g(repo, 'status', '--porcelain')).toBe('');
    expect((await runs.get(run.id)).adopting).toBeUndefined();
    g(repo, 'reset', '-q', '--hard', 'HEAD~1'); // 衝突要因を除く
    await expect(adopt(deps(), run.id, { workspaceId: a.id })).resolves.toBeDefined();
    expect((await runs.get(run.id)).adopted?.workspaceId).toBe(a.id);
  });

  ptyTest('dev から作った作業場の採用が dev に入る', async () => {
    g(repo, 'branch', 'dev');
    g(repo, 'checkout', '-q', 'dev');
    const { run } = await runs.create({ instruction: 'x', baseBranch: 'dev', shortName: 'dv', kindIds: ['fake1'] });
    const a = await wss.get(run.items[0].workspaceId);
    writeFileSync(join(a.path, 'd.txt'), 'd\n');
    await adopt(deps(), run.id, { workspaceId: a.id });
    expect(g(repo, 'ls-tree', '--name-only', 'dev')).toContain('d.txt');
    expect(g(repo, 'ls-tree', '--name-only', 'main')).not.toContain('d.txt');
  });

  ptyTest('merge 先と PR base は記録された元ブランチ（無ければ main）', async () => {
    g(repo, 'branch', 'dev');
    const { run } = await runs.create({ instruction: 'x', baseBranch: 'dev', shortName: 'rb', kindIds: ['fake1'] });
    const a = await wss.get(run.items[0].workspaceId);
    expect(await resolveBaseBranch(repo, a.branch, true)).toBe('dev');
    expect(await resolveBaseBranch(repo, 'no-record', true)).toBe('main');
  });

  ptyTest('検証結果が run メタデータに保存される', async () => {
    const { run, a } = await setup();
    const res = { state: 'passed' as const, exitCode: 0, tail: 'ok', durationMs: 5, timedOut: false };
    await runs.saveVerify(run.id, 'npm test', { [a.id]: res });
    const got = await new Runs(repo, wss, agents, kinds).get(run.id);
    expect(got.verify).toEqual({ command: 'npm test', results: { [a.id]: res } });
  });

  ptyTest('merge 後に markAdopted が失敗しても予約は残り、別候補の2つ目の merge は起きない', async () => {
    const { run, a, b } = await setup();
    writeFileSync(join(a.path, 'a-new.txt'), 'a\n');
    writeFileSync(join(b.path, 'b-new.txt'), 'b\n');
    const orig = runs.markAdopted.bind(runs);
    runs.markAdopted = async () => {
      throw new Error('disk full');
    };
    await expect(adopt(deps(), run.id, { workspaceId: a.id })).rejects.toThrow(/disk full/);
    runs.markAdopted = orig;
    const head = g(repo, 'rev-parse', 'main').trim();
    await expect(adopt(deps(), run.id, { workspaceId: b.id })).rejects.toMatchObject({ status: 409 });
    expect(g(repo, 'rev-parse', 'main').trim()).toBe(head);
    expect(readFileSync(join(repo, 'a-new.txt'), 'utf8')).toBe('a\n');
    expect(() => readFileSync(join(repo, 'b-new.txt'))).toThrow();
  });
});
