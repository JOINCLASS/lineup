// worktree の一覧・作成・削除と、変更・差分・比較。
import { createHash } from 'node:crypto';
import { existsSync, realpathSync, rmdirSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { conflictSides } from '../shared/conflictSides';
import { readBaseBranch } from './config';
import { readFile } from './files';
import { git } from './git';
import { repoKey, withRepoLock } from './repoMutex';

export class WorkspaceError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    /** 409 の理由（機械可読な短い説明） */
    readonly reason?: string,
  ) {
    super(message);
  }
}

export interface Workspace {
  id: string;
  path: string;
  branch: string;
  changedCount: number;
  ahead: number | null;
  behind: number | null;
  /** ↑↓ の基準ブランチ */
  baseBranch: string;
  /** 基準との差を出せない理由（出せるときは無い） */
  baseReason?: string;
  /** detached HEAD のとき true。branch は短い sha になる */
  detached: boolean;
  /** HEAD の sha */
  sha: string;
  isMain: boolean;
}

export interface Change {
  path: string;
  status: string;
  /** index（stage 済み）に変更がある */
  staged: boolean;
}

export const workspaceId = (path: string) => createHash('sha1').update(path).digest('hex').slice(0, 12);

export async function openRepo(dir: string): Promise<string> {
  try {
    return realpathSync((await git(dir, ['rev-parse', '--show-toplevel'])).trim());
  } catch {
    throw new WorkspaceError(`git リポジトリではない: ${dir}`);
  }
}

const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

export async function changes(path: string): Promise<Change[]> {
  const out = await git(path, ['status', '--porcelain', '-z', '--untracked-files=all']);
  const result: Change[] = [];
  const parts = out.split('\0').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const xy = parts[i].slice(0, 2);
    // 未解決の競合（DD AU UD UA DU AA UU）は未 stage の 'U'。git add で解決済みとして stage できる
    if (UNMERGED.has(xy)) {
      result.push({ path: parts[i].slice(3), status: 'U', staged: false });
      continue;
    }
    const [x, y] = [xy[0], xy[1]];
    const file = parts[i].slice(3);
    if (x !== ' ' && x !== '?' && y !== ' ' && y !== '?') {
      // index と作業ツリーの両方に変更がある（MM・AM 等）: Stage 済みと未 Stage の両方に出す
      result.push({ path: file, status: x, staged: true }, { path: file, status: y, staged: false });
    } else {
      result.push({ path: file, status: xy.trim() || '?', staged: x !== ' ' && x !== '?' });
    }
    if (parts[i][0] === 'R' || parts[i][0] === 'C') i++;
  }
  return result;
}

const realpathOr = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

const baseKey =(branch: string) => `branch.${branch}.workbenchBase`;

/** Workspaceの作成時に記録した元ブランチ。記録が無ければ undefined */
export async function readRecordedBase(repo: string, branch: string): Promise<string | undefined> {
  const v = (await git(repo, ['config', '--local', '--get', baseKey(branch)]).catch(() => '')).trim();
  return v && !v.startsWith('-') ? v : undefined;
}

/** 記録済みの元ブランチを 1 回の git 呼び出しでまとめて読む（一覧用） */
async function readAllRecordedBases(repo: string): Promise<Map<string, string>> {
  const out = await git(repo, ['config', '--local', '--get-regexp', String.raw`^branch\..*\.workbenchbase$`]).catch(() => '');
  const map = new Map<string, string>();
  for (const line of out.split('\n')) {
    const m = /^branch\.(.+)\.workbenchbase (\S.*)$/.exec(line);
    if (m && !m[2].startsWith('-')) map.set(m[1], m[2].trim());
  }
  return map;
}

/** merge 先・PR base の解決: 記録された元ブランチ → 承認済み設定の baseBranch → main */
export async function resolveBaseBranch(repo: string, branch: string, trusted: boolean): Promise<string> {
  return (await readRecordedBase(repo, branch)) ?? readBaseBranch(repo, trusted);
}

export class Workspaces {
  constructor(
    readonly repo: string,
    /** 設定（baseBranch など）を使ってよいか。未承認なら false */
    private trusted: () => boolean = () => true,
  ) {}

  /** 設定（baseBranch など）を使ってよいか */
  isTrusted(): boolean {
    return this.trusted();
  }

  async list(): Promise<Workspace[]> {
    const [out, recorded] = await Promise.all([git(this.repo, ['worktree', 'list', '--porcelain']), readAllRecordedBases(this.repo)]);
    const blocks = out.trim().split('\n\n').filter(Boolean);
    const alive = blocks
      .map((b, i) => ({ b, i }))
      // ディレクトリが消えた worktree（prunable）は一覧から外す。1件の欠落で全体を失敗させない
      .filter(({ b }) => existsSync(b.split('\n')[0].slice('worktree '.length)));
    const items = await Promise.all(
      alive.map(async ({ b, i }): Promise<Workspace | null> => {
        const lines = b.split('\n');
        let path: string;
        try {
          path = realpathSync(lines[0].slice('worktree '.length));
        } catch {
          return null; // 壊れた worktree 1件で一覧全体を失敗させない
        }
        const ref = lines.find((l) => l.startsWith('branch '));
        const sha = (lines.find((l) => l.startsWith('HEAD ')) ?? '').slice('HEAD '.length);
        const detached = !ref;
        const branch = ref ? ref.slice('branch refs/heads/'.length) : sha.slice(0, 7);
        const baseBranch = recorded.get(branch) ?? readBaseBranch(this.repo, this.trusted());
        let ahead: number | null = null;
        let behind: number | null = null;
        let baseReason: string | undefined;
        const baseOk = await git(this.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${baseBranch}^{commit}`]).then(
          () => true,
          () => false,
        );
        if (!baseOk) {
          baseReason = `基準ブランチ ${baseBranch} が無い`;
        } else if (!sha || /^0+$/.test(sha)) {
          baseReason = 'HEAD にコミットが無い';
        } else {
          try {
            const [a, bh] = (await git(path, ['rev-list', '--left-right', '--count', `${sha}...refs/heads/${baseBranch}`])).trim().split(/\s+/);
            ahead = Number(a);
            behind = Number(bh);
          } catch (e) {
            baseReason = `基準との差を計算できない: ${(e as Error).message}`;
          }
        }
        const changedCount = await changes(path).then(
          (c) => c.length,
          () => 0,
        );
        return { id: workspaceId(path), path, branch, changedCount, ahead, behind, baseBranch, ...(baseReason ? { baseReason } : {}), detached, sha, isMain: i === 0 };
      }),
    );
    return items.filter((w): w is Workspace => w !== null);
  }

  async get(id: string): Promise<Workspace> {
    const ws = (await this.list()).find((w) => w.id === id);
    if (!ws) throw new WorkspaceError('Workspaceが見つからない', 404);
    return ws;
  }

  async create(branch: string, base?: string): Promise<Workspace> {
    return withRepoLock(await repoKey(this.repo), () => this.createUnlocked(branch, base));
  }

  /**
   * 短い名前から空いているブランチ名を採番して作成する。
   * 採番（空き確認）と作成を同じリポジトリロック内で行い、同名の同時作成でも重複させない。
   * ロック内は git の作成だけ。準備コマンドなど長い処理は呼び出し側がロックの外で行う。
   */
  async createNumbered(shortName: string, base?: string): Promise<Workspace> {
    return withRepoLock(await repoKey(this.repo), () => this.createNumberedUnlocked(shortName, base));
  }

  /** createNumbered のロック無し版。呼び出し側が withRepoLock の中で呼ぶ（ロックは再入できない） */
  async createNumberedUnlocked(shortName: string, base?: string): Promise<Workspace> {
    const taken = new Set((await this.list()).map((w) => w.branch));
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? shortName : `${shortName}-${n}`;
      if (taken.has(candidate)) continue;
      const refExists = await git(this.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${candidate}`]).then(
        () => true,
        () => false,
      );
      if (refExists || existsSync(join(`${this.repo}.worktrees`, candidate))) continue;
      return this.createUnlocked(candidate, base);
    }
  }

  private async createUnlocked(branch: string, base?: string): Promise<Workspace> {
    if (base !== undefined && (base === '' || base.startsWith('-'))) throw new WorkspaceError(`不正な元ブランチ: ${base}`);
    if (!branch || branch.startsWith('-')) throw new WorkspaceError(`不正なブランチ名: ${branch}`);
    try {
      await git(this.repo, ['check-ref-format', '--branch', branch]);
    } catch {
      throw new WorkspaceError(`不正なブランチ名: ${branch}`);
    }
    if ((await this.list()).some((w) => w.branch === branch)) throw new WorkspaceError(`既にWorkspaceがある: ${branch}`);
    const path = join(`${this.repo}.worktrees`, branch);
    const exists = await git(this.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).then(
      () => true,
      () => false,
    );
    // 新規ブランチの起点はローカルブランチに限る（引数配列で git を呼ぶ。シェルは経由しない）
    if (!exists && base) {
      const baseOk = await git(this.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${base}^{commit}`]).then(
        () => true,
        () => false,
      );
      if (!baseOk) throw new WorkspaceError(`元ブランチが無い: ${base}`, 404);
    }
    try {
      await git(this.repo, exists ? ['worktree', 'add', path, branch] : ['worktree', 'add', '-b', branch, path, ...(base ? [`refs/heads/${base}`] : [])]);
    } catch (e) {
      throw new WorkspaceError((e as Error).message);
    }
    // 明示された元ブランチだけを記録する（無指定なら承認済み設定 → main の順で解決する）
    if (!exists && base) await git(this.repo, ['config', '--local', baseKey(branch), base]);
    return this.get(workspaceId(realpathSync(path)));
  }

  async remove(id: string): Promise<void> {
    return withRepoLock(await repoKey(this.repo), () => this.removeUnlocked(id));
  }

  /** 削除できるかを確かめる（実削除と同じ判定）。削除不可なら理由つきの WorkspaceError（409） */
  async checkRemovable(id: string, allowDirty = false): Promise<void> {
    const ws = await this.get(id);
    if (ws.isMain) throw new WorkspaceError('メインのWorkspaceは削除できない');
    if (ws.changedCount > 0 && !allowDirty) throw new WorkspaceError('未コミットの変更があるため削除できない', 400, 'dirty');
    const list = await git(this.repo, ['worktree', 'list', '--porcelain']);
    for (const block of list.split('\n\n')) {
      const lines = block.split('\n');
      const p = lines.find((l) => l.startsWith('worktree '))?.slice(9);
      if (!p || realpathOr(p) !== ws.path) continue;
      const lock = lines.find((l) => l === 'locked' || l.startsWith('locked '));
      if (lock) throw new WorkspaceError(`Workspaceがロックされているため削除できない${lock.length > 7 ? `（${lock.slice(7)}）` : ''}`, 400, 'locked');
    }
  }

  /** remove のロック無し版。呼び出し側が withRepoLock の中で呼ぶ */
  async removeUnlocked(id: string, allowDirty = false): Promise<void> {
    const ws = await this.get(id);
    await this.checkRemovable(id, allowDirty);
    await git(this.repo, ['worktree', 'remove', ...(allowDirty ? ['--force'] : []), ws.path]);
    // feat/x のようなブランチ名で作った親ディレクトリが空で残ると、後で同名のWorkspaceを作れなくなる
    const root = join(realpathSync(this.repo) + '.worktrees');
    for (let dir = dirname(ws.path); dir.startsWith(root + sep); dir = dirname(dir)) {
      try {
        rmdirSync(dir); // 空でなければ失敗するので、他のWorkspaceは巻き込まない
      } catch {
        break;
      }
    }
  }

  /** base 指定時は merge-base 時点の内容と作業ツリーを比べる（commit 済みの変更も差分に出る） */
  async diff(id: string, path: string, base?: string, conflict = false) {
    const ws = await this.get(id);
    if (conflict && base && !base.startsWith('-')) {
      // 競合の Diff: 左 = Base branch の最新、右 = タスクのブランチ（マージの前後で変わらない）
      const sides = conflictSides(base);
      const show = (ref: string) => git(ws.path, ['show', `${ref}:${path}`]).catch(() => '');
      return { path, head: await show(sides.left.ref), working: await show(sides.right.ref) };
    }
    let ref = 'HEAD';
    if (base && !base.startsWith('-')) ref = (await git(ws.path, ['merge-base', '--end-of-options', base, 'HEAD']).catch(() => 'HEAD')).trim();
    const head = await git(ws.path, ['show', `${ref}:${path}`]).catch(() => '');
    const working = await readFile(ws.path, path).catch(() => '');
    return { path, head, working };
  }
}
