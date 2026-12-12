import type { createApi } from './api';
import { parseDiff, type DiffFile, type DiffHunk } from './hunkDiff';

type Api = ReturnType<typeof createApi>;

export type HunkOp = 'stage' | 'unstage';

/** hunk 1 つを stage / unstage する。失敗は例外で伝える */
export async function runHunk(api: Api, id: string, file: DiffFile, hunk: DiffHunk, op: HunkOp): Promise<void> {
  await api.hunk(id, file.path, hunk.patch, op);
}

/** 未 stage と stage 済みの差分を取り直す */
export async function loadHunks(api: Api, id: string): Promise<{ unstaged: DiffFile[]; staged: DiffFile[] }> {
  const unstaged = await api.diffScope(id, 'unstaged');
  const staged = await api.diffScope(id, 'staged');
  return { unstaged: parseDiff(unstaged.text), staged: parseDiff(staged.text) };
}
