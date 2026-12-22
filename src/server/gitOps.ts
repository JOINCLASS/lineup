// Workspaceの git 操作（stage / unstage / commit / diff / merge）。すべて引数配列の子プロセスで実行する。
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { git, GitError } from './git';
import { safePath } from './files';
import { withRepo } from './repoMutex';
import { conflictMarkerFiles } from './conflictMarkers';

export interface DiffResult {
  text: string;
  truncated: boolean;
}
export type MergeResult = { ok: true; output: string } | { ok: false; reason: string; conflicts: string[] };

export interface DiffStat {
  files: number;
  added: number;
  deleted: number;
}

/**
 * 変更量。Base branch との merge-base から作業ツリーまでの差分（Base 側が進んでも削除として数えない）に、
 * untracked ファイルの行数を足す。base は利用者入力なのでオプション注入を防ぐ。
 */
export interface ChangedEntry {
  path: string;
  /** A 新規 / D 削除 / R 改名 / M 変更 */
  status: 'A' | 'D' | 'R' | 'M';
}

/**
 * 変更を数える比較元。通常は merge-base（作業ツリーとの差）。マージ途中（競合の準備後）は作業ツリーに Base の変更が混ざるので、
 * タスクの変更だけを三点 diff（`base...HEAD`）で数える
 */
async function diffBaseArgs(cwd: string, base: string): Promise<string[]> {
  const merging = await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
  if (merging) return [`${base}...HEAD`];
  return [(await git(cwd, ['merge-base', '--end-of-options', base, 'HEAD'])).trim()];
}

/** Base branch との merge-base から作業ツリーまでの変更ファイル（commit 済み・未 commit・未追跡）。タスク画面と Workspace の Git 欄が共有する */
export async function changedEntries(cwd: string, base: string): Promise<ChangedEntry[]> {
  if (base.startsWith('-')) throw new GitError('不正なブランチ名');
  const parts = (await git(cwd, ['diff', '--name-status', '-z', '-M', '--end-of-options', ...(await diffBaseArgs(cwd, base)), '--'])).split('\0');
  const map = new Map<string, ChangedEntry['status']>();
  for (let i = 0; i < parts.length && parts[i]; i++) {
    const code = parts[i][0];
    if (code === 'R' || code === 'C') {
      map.set(parts[i + 2], code === 'R' ? 'R' : 'A');
      i += 2;
    } else {
      map.set(parts[i + 1], code === 'A' ? 'A' : code === 'D' ? 'D' : 'M');
      i += 1;
    }
  }
  for (const f of (await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean)) map.set(f, 'A');
  return [...map].map(([path, status]) => ({ path, status })).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export async function diffStat(cwd: string, base: string): Promise<DiffStat> {
  if (base.startsWith('-')) throw new GitError('不正なブランチ名');
  const n = (x: string) => (x === '-' ? 0 : Number(x) || 0);
  const rows = (await git(cwd, ['diff', '--numstat', '-M', '--end-of-options', ...(await diffBaseArgs(cwd, base)), '--'])).split('\n').filter(Boolean).map((l) => l.split('\t'));
  const stat = { files: rows.length, added: rows.reduce((a, r) => a + n(r[0]), 0), deleted: rows.reduce((a, r) => a + n(r[1]), 0) };
  const untracked = (await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  for (const f of untracked) {
    stat.files++;
    try {
      const abs = join(cwd, f);
      if (!(await fs.lstat(abs)).isFile()) continue;
      const buf = await fs.readFile(abs);
      if (buf.length === 0 || buf.subarray(0, 8000).includes(0)) continue;
      stat.added += buf.toString('utf8').split('\n').length - (buf[buf.length - 1] === 10 ? 1 : 0);
    } catch {
      // 読めないファイルは行数に入れない
    }
  }
  return stat;
}

const DEFAULT_MAX_LINES = 5000;
const DEFAULT_MAX_BYTES = 1024 * 1024;

/** Workspace内（.git 以外）のパスだけを許可し、git に渡す相対パスへ正規化する */
async function checkedPaths(cwd: string, files: string[]): Promise<string[]> {
  if (!Array.isArray(files) || files.length === 0) throw new GitError('ファイルを指定してください');
  for (const f of files) {
    if (typeof f !== 'string' || f === '' || f.startsWith('-')) throw new GitError(`不正なパス: ${String(f)}`);
    await safePath(cwd, f); // 外・.git は PathError
  }
  return files;
}

export const stage = (cwd: string, files: string[]): Promise<void> => withRepo(cwd, () => stageUnlocked(cwd, files));
export async function stageUnlocked(cwd: string, files: string[]): Promise<void> {
  await git(cwd, ['--literal-pathspecs', 'add', '--', ...(await checkedPaths(cwd, files))]);
}

export const unstage = (cwd: string, files: string[]): Promise<void> => withRepo(cwd, () => unstageUnlocked(cwd, files));
async function unstageUnlocked(cwd: string, files: string[]): Promise<void> {
  const paths = await checkedPaths(cwd, files);
  const hasHead = await git(cwd, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false);
  if (hasHead) await git(cwd, ['reset', '-q', '--', ...paths]);
  else await git(cwd, ['rm', '--cached', '-r', '-q', '--', ...paths]);
}

/** hunk の拒否（現在の差分との不一致・モード系ヘッダ）。409 と理由で返す */
export class HunkRejectedError extends Error {
  readonly status = 409;
  constructor(readonly reason: string) {
    super(reason);
  }
}

// モード変更・新規/削除・rename/copy・バイナリのヘッダ行（git apply が index のモードや内容を変えうるもの）
const MODE_HEADER = /^(old mode|new mode|new file mode|deleted file mode|rename from|rename to|copy from|copy to|similarity index|GIT binary patch)/m;

/** パッチ（またはその差分）をヘッダと hunk ごとの本文に分ける。hunk は末尾の改行を除いて比べる */
const splitHunks = (text: string): string[] =>
  text
    .split(/^(?=@@ )/m)
    .slice(1)
    .map((h) => h.replace(/\n+$/, ''));

/** 受け取った hunk がすべて、対象ファイル 1 本分の現在の差分（stage: git diff / unstage: git diff --cached）に含まれるか */
async function checkAgainstCurrentDiff(cwd: string, file: string, patch: string, op: 'stage' | 'unstage'): Promise<void> {
  const current = await git(cwd, ['--literal-pathspecs', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', ...(op === 'unstage' ? ['--cached'] : []), '--', file]);
  const available = new Set(splitHunks(current));
  const wanted = splitHunks(patch);
  if (wanted.length === 0 || wanted.some((h) => !available.has(h))) {
    throw new HunkRejectedError(
      op === 'stage' ? '現在の作業ツリーの差分に無い hunk です。差分を再読込してください' : '現在の stage 済みの差分に無い hunk です。差分を再読込してください',
    );
  }
}

/** 1 ファイル・テキストの差分だけを許す。他パス・rename/copy・バイナリ・新規/削除を含むパッチは拒否 */
function checkHunkPatch(path: string, patch: string): void {
  if (typeof patch !== 'string' || patch.trim() === '') throw new GitError('パッチが空です');
  const mode = MODE_HEADER.exec(patch.slice(0, /^@@ /m.test(patch) ? patch.search(/^@@ /m) : undefined));
  if (mode || /^GIT binary patch/m.test(patch)) throw new HunkRejectedError('モード変更・新規/削除・rename/copy・バイナリを含むパッチは拒否されます');
  if (/^Binary files /m.test(patch)) throw new GitError('バイナリは hunk 単位の操作の対象外です');
  const heads = patch.match(/^diff --git .*$/gm) ?? [];
  if (heads.length !== 1 || !patch.startsWith('diff --git ')) throw new GitError('パッチは指定ファイル 1 件のみを含めてください');
  if (heads[0] !== 'diff --git a/' + path + ' b/' + path) throw new GitError('パッチの対象が指定ファイルと一致しません');
  if (/^(rename|copy|similarity|dissimilarity) /m.test(patch)) throw new GitError('リネーム・コピーは対象外です');
  if (/^(new|deleted) file mode /m.test(patch)) throw new GitError('新規・削除ファイルは hunk 単位の操作の対象外です');
  // ---/+++ はヘッダー（最初の @@ より前）だけが対象。本文の `--- x`（`-- x` の削除）を誤認しない
  for (const l of patch.slice(0, patch.search(/^@@ /m)).split('\n')) {
    const m = /^(---|\+\+\+) (.*)$/.exec(l);
    if (!m) continue;
    if (m[2] === '/dev/null') throw new GitError('新規・削除ファイルは hunk 単位の操作の対象外です');
    if (m[2] !== (m[1] === '---' ? 'a/' : 'b/') + path) throw new GitError('パッチの対象が指定ファイルと一致しません');
  }
  if (!/^@@ /m.test(patch)) throw new GitError('hunk がありません');
}

/** 差分の hunk パッチを index にだけ反映する（stage）／index から外す（unstage = -R） */
export type HunkOpKind = 'stage' | 'unstage' | 'discard';
/** discard は作業ツリーの変更だけを逆適用して取り消す（index は触らない） */
export const applyHunk = (cwd: string, path: string, patch: string, op: HunkOpKind): Promise<void> =>
  withRepo(cwd, () => applyHunkUnlocked(cwd, path, patch, op));
export async function applyHunkUnlocked(cwd: string, path: string, patch: string, op: HunkOpKind): Promise<void> {
  if (op !== 'stage' && op !== 'unstage' && op !== 'discard') throw new GitError('op は stage・unstage・discard のいずれか');
  const [file] = await checkedPaths(cwd, [path]);
  checkHunkPatch(file, patch);
  const tracked = await git(cwd, ['--literal-pathspecs', 'ls-files', '--error-unmatch', '--', file]).then(() => true, () => false);
  if (!tracked) throw new GitError('untracked ファイルは hunk 単位の操作の対象外です');
  await checkAgainstCurrentDiff(cwd, file, patch, op === 'discard' ? 'stage' : op);
  const dir = await fs.mkdtemp(join(tmpdir(), 'wb-hunk-'));
  const patchFile = join(dir, 'p.patch');
  try {
    await fs.writeFile(patchFile, patch.endsWith('\n') ? patch : patch + '\n');
    await git(cwd, ['apply', ...(op === 'discard' ? [] : ['--cached']), '--whitespace=nowarn', ...(op === 'stage' ? [] : ['-R']), patchFile]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function stagedFiles(cwd: string): Promise<string[]> {
  const out = await git(cwd, ['diff', '--cached', '--name-only', '-z']);
  return out.split('\0').filter(Boolean);
}

export const commit = (cwd: string, message: string): Promise<void> => withRepo(cwd, () => commitUnlocked(cwd, message));
export async function commitUnlocked(cwd: string, message: string): Promise<void> {
  if (typeof message !== 'string' || message.trim() === '') throw new GitError('コミットメッセージが空です');
  const unmerged = (await git(cwd, ['diff', '--name-only', '--diff-filter=U', '-z']).catch(() => '')).split('\0').filter(Boolean);
  const unresolved = () =>
    new GitError(`Commit できません: 未解決の競合が ${unmerged.length} 件あります（${unmerged.join(', ')}）\n競合マーカーを解消して Stage してください\n${unmerged.map((f) => `U ${f}`).join('\n')}`);
  const merging = await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
  if (merging) {
    // merge の途中: 印が残るうちは確定しない。印が無ければ、競合ファイルを解決済みとして Stage し、Stage 0 件でも確定できる
    if (unmerged.length > 0 && conflictMarkerFiles(cwd, unmerged).length > 0) throw unresolved();
    const marked = conflictMarkerFiles(cwd, await stagedFiles(cwd));
    if (marked.length) throw new GitError(`競合マーカーが残っています（${marked.join(', ')}）`);
    if (unmerged.length > 0) await git(cwd, ['--literal-pathspecs', 'add', '--', ...unmerged]);
  } else {
    if (unmerged.length > 0) throw unresolved();
    if ((await stagedFiles(cwd)).length === 0) throw new GitError('stage された変更がありません');
  }
  try {
    await git(cwd, ['commit', '-q', '-m', message]);
  } catch (e) {
    // git の実エラー（hook の失敗・ユーザー未設定など）の先頭行を要約にし、全文は detail へ
    const raw = (e as Error).message.trim();
    throw new GitError(`Commit に失敗しました: ${raw.split('\n')[0]}\n${raw}`);
  }
}

/** 未コミット（stage 済み・未 stage・新規ファイル）を含む差分。base 指定時は base からの差分。上限超過は省略を明示する */
export async function diff(
  cwd: string,
  opts: { base?: string; scope?: 'staged' | 'unstaged'; maxLines?: number; maxBytes?: number } = {},
): Promise<DiffResult> {
  const { base, maxLines = DEFAULT_MAX_LINES, maxBytes = DEFAULT_MAX_BYTES } = opts;
  if (base !== undefined && (base === '' || base.startsWith('-'))) throw new GitError('不正な base');
  // 新規ファイルも差分に出すため、intent-to-add 相当を一時インデックスで行う
  const untracked = (await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  const tmpIndex = await tempIndex(cwd);
  const env = { GIT_INDEX_FILE: tmpIndex };
  try {
    if (untracked.length) await gitEnv(cwd, env, ['--literal-pathspecs', 'add', '--', ...untracked]);
    const target = base ? await git(cwd, ['merge-base', base, 'HEAD']).then((s) => s.trim()) : 'HEAD';
    // scope: staged = index と HEAD の差、unstaged = 作業ツリーと index の差（新規ファイルを含む）。省略時は HEAD との差
    let text =
      opts.scope === 'staged'
        ? await git(cwd, ['diff', '--no-color', '--cached', '--'])
        : await gitEnv(cwd, env, opts.scope === 'unstaged' ? ['diff', '--no-color', '--'] : ['diff', '--no-color', target, '--']);
    let truncated = false;
    const lines = text.split('\n');
    if (lines.length > maxLines) {
      text = lines.slice(0, maxLines).join('\n');
      truncated = true;
    }
    if (Buffer.byteLength(text) > maxBytes) {
      text = Buffer.from(text).subarray(0, maxBytes).toString();
      truncated = true;
    }
    if (truncated) text += `\n... 差分が大きいため以降は省略しました（上限 ${maxLines} 行 / ${maxBytes} バイト）\n`;
    return { text, truncated };
  } finally {
    await fs.rm(dirname(tmpIndex), { recursive: true, force: true });
  }
}

async function tempIndex(cwd: string): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'wb-idx-'));
  const path = join(dir, 'index');
  const real = (await git(cwd, ['rev-parse', '--git-path', 'index'])).trim();
  await fs.copyFile(resolve(cwd, real), path).catch(() => undefined);
  return path;
}

const gitEnv = (cwd: string, env: Record<string, string>, args: string[]): Promise<string> => git(cwd, args, env);

/** cwd の現在ブランチへ source を merge する。失敗時は必ず中止して作業ツリーを元に戻す */
export const merge = (cwd: string, source: string, mode: 'ff' | 'merge'): Promise<MergeResult> => withRepo(cwd, () => mergeUnlocked(cwd, source, mode));
export async function mergeUnlocked(cwd: string, source: string, mode: 'ff' | 'merge'): Promise<MergeResult> {
  if (source === '' || source.startsWith('-')) throw new GitError('不正なブランチ名');
  if (mode !== 'ff' && mode !== 'merge') throw new GitError('mode は ff か merge');
  const args = mode === 'ff' ? ['merge', '--ff-only', source] : ['merge', '--no-ff', '--no-edit', source];
  try {
    return { ok: true, output: await git(cwd, args) };
  } catch (e) {
    const conflicts = (await git(cwd, ['diff', '--name-only', '--diff-filter=U', '-z']).catch(() => ''))
      .split('\0')
      .filter(Boolean);
    const merging = await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
    if (merging) await git(cwd, ['merge', '--abort']);
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      conflicts,
      reason: conflicts.length ? `衝突しました: ${conflicts.join(', ')}` : msg,
    };
  }
}
