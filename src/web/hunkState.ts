import type { createApi } from './api';
import { parseDiff, type DiffFile, type DiffHunk } from './hunkDiff';

type Api = ReturnType<typeof createApi>;

export type HunkOp = 'stage' | 'unstage' | 'discard';

/** hunk 1 つを stage / unstage する。失敗は例外で伝える */
export async function runHunk(api: Api, id: string, file: DiffFile, hunk: DiffHunk, op: HunkOp): Promise<void> {
  await api.hunk(id, file.path, hunk.patch, op);
}

export type HunkState = { unstaged: DiffFile[]; staged: DiffFile[] };

/**
 * hunk を適用し、成否にかかわらず差分を取り直す（1 つ適用すると他の hunk の行番号がずれる。
 * 409 で拒否された場合も、画面の差分が古いことが原因なので最新にする）。
 * 失敗の理由は error に入れ、再取得に失敗したときは hunks を undefined にする。
 */
export async function applyHunkAndReload(
  api: Api,
  id: string,
  file: DiffFile,
  hunk: DiffHunk,
  op: HunkOp,
): Promise<{ error: string; hunks?: HunkState }> {
  let error = '';
  try {
    await runHunk(api, id, file, hunk, op);
  } catch (e) {
    error = (e as Error).message;
  }
  const hunks = await loadHunks(api, id).catch(() => undefined);
  return { error, hunks };
}

/** 未 stage と stage 済みの差分を取り直す */
export async function loadHunks(api: Api, id: string): Promise<{ unstaged: DiffFile[]; staged: DiffFile[] }> {
  const unstaged = await api.diffScope(id, 'unstaged');
  const staged = await api.diffScope(id, 'staged');
  return { unstaged: parseDiff(unstaged.text), staged: parseDiff(staged.text) };
}
