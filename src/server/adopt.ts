// 採用: 選んだ作業場の変更を commit し、元ブランチへ merge して、指定に応じて残りの作業場を削除する。
import type { Agents } from './agents';
import { git } from './git';
import { commit, merge, stage } from './gitOps';
import type { Runs } from './runs';
import { changes, WorkspaceError, type Workspaces } from './workspaces';

export interface AdoptResult {
  mode: 'ff' | 'merge';
  committed: boolean;
  removed: string[];
  /** 削除できなかった作業場（理由付き） */
  kept: { workspaceId: string; reason: string }[];
}

const isAncestor = (cwd: string, a: string, b: string) =>
  git(cwd, ['merge-base', '--is-ancestor', a, b]).then(() => true, () => false);

export async function adopt(
  deps: { runs: Runs; workspaces: Workspaces; agents: Agents },
  runId: string,
  input: { workspaceId: string; cleanup?: boolean; message?: string },
): Promise<AdoptResult> {
  const { runs, workspaces, agents } = deps;
  const run = await runs.get(runId);
  if (run.adopted) throw new WorkspaceError('採用済みの run group は再採用できない', 409);
  const item = run.items.find((i) => i.workspaceId === input.workspaceId);
  if (!item) throw new WorkspaceError('この run group の作業場ではない', 400);
  const ws = await workspaces.get(item.workspaceId);

  // 元ブランチはメイン作業場にチェックアウトされている必要がある
  const head = (await git(workspaces.repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (head !== run.baseBranch) throw new WorkspaceError(`メイン作業場が元ブランチ ${run.baseBranch} ではない（現在 ${head}）`, 409);

  // 未コミット変更を commit する
  const pending = await changes(ws.path);
  if (pending.length > 0) {
    await stage(ws.path, pending.map((c) => c.path));
    await commit(ws.path, input.message?.trim() || `採用: ${run.shortName} (${item.kind})`);
  }

  // 既定: ff 可能なら ff、不可なら merge commit
  const mode = (await isAncestor(workspaces.repo, 'HEAD', item.branch)) ? 'ff' : 'merge';
  const res = await merge(workspaces.repo, item.branch, mode);
  if (!res.ok) throw new WorkspaceError(res.reason, 409); // merge 側で中止済み。片付けはしない

  await runs.markAdopted(runId, item.workspaceId);

  const removed: string[] = [];
  const kept: AdoptResult['kept'] = [];
  if (input.cleanup) {
    for (const other of run.items) {
      if (other.workspaceId === item.workspaceId) continue;
      try {
        const sessions = agents.list(other.workspaceId);
        for (const s of sessions) agents.stop(s.id);
        // 終了を待ってから消す（負荷が高いと終了前に削除して失敗することがある）
        await Promise.all(sessions.map((s) => Promise.resolve().then(() => agents.wait(s.id, 'exited', 5000)).catch(() => undefined)));
        await workspaces.remove(other.workspaceId).catch(async () => {
          await new Promise((r) => setTimeout(r, 300));
          await workspaces.remove(other.workspaceId);
        });
        removed.push(other.workspaceId);
      } catch (e) {
        kept.push({ workspaceId: other.workspaceId, reason: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return { mode, committed: pending.length > 0, removed, kept };
}
