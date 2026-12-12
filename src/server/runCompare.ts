// 比較 API の実体: 候補ごとの指標と、2 候補の同一ファイルの内容取得。
import { promises as fs } from 'node:fs';
import { PathError, safePath } from './files';
import type { Runs } from './runs';
import type { VerifyResult } from './verify';
import { WorkspaceError, type Workspaces } from './workspaces';

/** 差分に載せる 1 ファイルの上限 */
export const DIFF_MAX_BYTES = 512 * 1024;

export type VerifyView = { state: 'not-run' } | VerifyResult;

export interface DiffSide {
  exists: boolean;
  content: string;
  /** 上限超過またはバイナリで内容を省略した */
  omitted?: boolean;
  size?: number;
  reason?: string;
}

async function readSide(root: string, rel: string): Promise<DiffSide> {
  const p = await safePath(root, rel);
  let st;
  try {
    st = await fs.stat(p);
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') return { exists: false, content: '' };
    throw e;
  }
  if (!st.isFile()) throw new PathError('ファイルではない');
  if (st.size > DIFF_MAX_BYTES) return { exists: true, content: '', omitted: true, size: st.size, reason: `${DIFF_MAX_BYTES} バイトを超えるため省略` };
  const buf = await fs.readFile(p);
  if (buf.includes(0)) return { exists: true, content: '', omitted: true, size: st.size, reason: 'バイナリのため省略' };
  return { exists: true, content: buf.toString('utf8'), size: st.size };
}

export async function compareRun(runs: Runs, id: string) {
  const status = await runs.status(id);
  const results = status.verify?.results ?? {};
  return {
    runId: status.id,
    baseBranch: status.baseBranch,
    adopted: status.adopted ?? null,
    verifyCommand: status.verify?.command ?? null,
    candidates: status.items.map((i) => ({
      id: i.workspaceId,
      kind: i.kind,
      branch: i.branch,
      state: i.state,
      elapsedMs: i.elapsedMs,
      changedFiles: i.changedFiles,
      additions: i.additions,
      deletions: i.deletions,
      verify: (results[i.workspaceId] ?? { state: 'not-run' }) as VerifyView,
      score: i.score,
      durationMs: i.durationMs,
      tokens: i.tokens,
      costUsd: i.costUsd,
    })),
  };
}

export async function diffRun(runs: Runs, workspaces: Workspaces, id: string, file: string, a: string, b: string) {
  const run = await runs.get(id);
  const side = async (wsId: string) => {
    if (!run.items.some((i) => i.workspaceId === wsId)) throw new WorkspaceError(`この run の候補ではない: ${wsId}`, 400);
    return readSide((await workspaces.get(wsId)).path, file);
  };
  // 両側とも検査を通してから返す（片側だけ拒否されても内容を漏らさない）
  const [sa, sb] = await Promise.all([side(a), side(b)]);
  return { file, a: sa, b: sb };
}
