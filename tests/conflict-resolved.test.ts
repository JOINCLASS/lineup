// 競合の解消判定: ファイル内に競合マーカーが残っていれば解消済みと見なさない
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { hasConflictMarkers } from '../src/shared/conflictMarkers';
import { conflictMarkerFiles } from '../src/server/conflictMarkers';

const dir = mkdtempSync(join(tmpdir(), 'wb-conflict-resolved-'));
afterAll(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe('hasConflictMarkers', () => {
  test('マーカーが残っていれば解消済みと判定されない', () => {
    expect(hasConflictMarkers('a\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\n')).toBe(true);
    expect(hasConflictMarkers('a\n>>>>>>> main\n')).toBe(true);
    expect(hasConflictMarkers('a\n=======\nb\n')).toBe(true);
  });
  test('マーカーが無ければ解消済みと判定される', () => {
    expect(hasConflictMarkers('one\nresolved\nthree\n')).toBe(false);
    expect(hasConflictMarkers('a = "<<<<<<<"\n  ======= indented\n')).toBe(false);
  });
});

describe('conflictMarkerFiles', () => {
  test('マーカーの残るファイルだけを返す。無いファイル・作業場の外は無視する', () => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'bad.txt'), 'x\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n');
    writeFileSync(join(dir, 'sub', 'ok.txt'), 'fine\n');
    expect(conflictMarkerFiles(dir, ['bad.txt', 'sub/ok.txt', 'gone.txt', '../etc/passwd'])).toEqual(['bad.txt']);
  });
});

// ---- T4: Workspace 内の競合解決 ----
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { conflictFileDetails } from '../src/server/conflictMarkers';
import { conflictMergeReason } from '../src/shared/mergeability';
import { loadLineupDemo } from '../src/server/lineupDemo';

const g = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

describe('conflictFileDetails（本物の git merge 途中）', () => {
  test('印と塊を返し、印を消すと marks が 0 になる', () => {
    const repo = join(dir, 'real');
    mkdirSync(repo);
    g(repo, 'init', '-q', '-b', 'main');
    writeFileSync(join(repo, 'a.txt'), 'one\ntwo\nthree\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'init');
    g(repo, 'checkout', '-qb', 'task');
    writeFileSync(join(repo, 'a.txt'), 'one\ntask\nthree\n');
    g(repo, 'commit', '-qam', 'task');
    g(repo, 'checkout', '-q', 'main');
    writeFileSync(join(repo, 'a.txt'), 'one\nmain\nthree\n');
    g(repo, 'commit', '-qam', 'main');
    g(repo, 'checkout', '-q', 'task');
    expect(() => g(repo, 'merge', '--no-edit', 'main')).toThrow();
    const d = conflictFileDetails(repo, ['a.txt']);
    expect(d).toHaveLength(1);
    expect(d[0].path).toBe('a.txt');
    expect(d[0].marks).toBe(1);
    expect(d[0].blocks[0]).toMatchObject({ line: 2, task: ['task'], main: ['main'] });
    writeFileSync(join(repo, 'a.txt'), 'one\nmain\nthree\n');
    expect(conflictFileDetails(repo, ['a.txt'])[0]).toMatchObject({ path: 'a.txt', marks: 0, blocks: [] });
  });
});

describe('見本の競合は本物の merge の途中', () => {
  test('MERGE_HEAD があり、未解決ファイルが競合の一覧と一致し、HEAD がタスク側・main がもう片方', () => {
    const d = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: dir })!;
    const t = d.tasks.find((x) => x.status === 'conflict')!;
    const ws = d.workspaces[t.id].path;
    const mh = g(ws, 'rev-parse', '--git-path', 'MERGE_HEAD').trim();
    expect(existsSync(mh.startsWith('/') ? mh : join(ws, mh))).toBe(true);
    const unmerged = g(ws, 'diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean).sort();
    expect(unmerged).toEqual([...t.conflictFiles!].sort());
    const text = readFileSync(join(ws, t.conflictFiles![0]), 'utf8');
    expect(text).toMatch(/^<<<<<<< HEAD\n[\s\S]*タスク[\s\S]*=======\n[\s\S]*base[\s\S]*>>>>>>> main$/m);
  });
});

describe('Merge の押せない理由（D2 の書き方）', () => {
  test('記号を並べず、件数・ファイル名・次の操作を言う', () => {
    const r = conflictMergeReason({ status: 'conflict', conflictMarkers: true, conflictFiles: ['src/app.ts', 'src/router.ts'] })!;
    expect(r).toBe('競合が 2 ファイルに残っています（app.ts・router.ts）。塊の上のボタンで選んで保存してください');
    expect(r).not.toMatch(/<{7}|={7}|>{7}/);
  });
  test('保存しただけ（merge の途中・印なし）は Commit を促す', () => {
    expect(conflictMergeReason({ status: 'conflict', merging: true, conflictMarkers: false, conflictResolved: false })).toBe('Merge を確定する（Commit）と押せます');
  });
});

describe('見本で「main 側を使う」を選ぶと base 側が残る', () => {
  test('resolveConflict(main) は base 側の行を返しタスク側を捨てる', async () => {
    const { findConflictBlocks, resolveConflict } = await import('../src/shared/conflictBlocks');
    mkdirSync(join(dir, 'pick'));
    const d = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: join(dir, 'pick') })!;
    const t = d.tasks.find((x) => x.status === 'conflict')!;
    const lines = readFileSync(join(d.workspaces[t.id].path, t.conflictFiles![0]), 'utf8').split('\n');
    const b = findConflictBlocks(lines)[0];
    const out = resolveConflict(lines, b, 'main').join('\n');
    expect(out).toContain('base 側');
    expect(out).not.toContain('タスク側');
  });
});
