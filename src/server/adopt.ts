// 採用: 選んだ作業場の変更を commit し、元ブランチへ merge して、指定に応じて残りの作業場を削除する。
import type { Agents } from './agents';
import { git } from './git';
import { commitUnlocked, mergeUnlocked, stageUnlocked } from './gitOps';
import { withRepo } from './repoMutex';
import type { Runs } from './runs';
import { changes, resolveBaseBranch, WorkspaceError, type Workspaces } from './workspaces';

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
  const item = run.items.find((i) => i.workspaceId === input.workspaceId);
  if (!item) throw new WorkspaceError('この run group の作業場ではない', 400);

  // 1. 予約（二重採用は 409）。ロック待ちの前に取るので、負けた側はすぐ断られる
  await runs.reserve(runId, item.workspaceId);
  let mode: 'ff' | 'merge';
  let committed: boolean;
  try {
    // 2. 確認・commit・merge はリポジトリのロック内で行う（ここまでの失敗は merge 前なので予約を戻す）
    ({ mode, committed } = await withRepo(workspaces.repo, async () => {
      const ws = await workspaces.get(item.workspaceId);
      // merge 先: 記録された元ブランチ → 承認済み設定 → main
      const target = await resolveBaseBranch(workspaces.repo, item.branch, workspaces.isTrusted());
      const head = (await git(workspaces.repo, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      if (head !== target) {
        throw new WorkspaceError(`メイン作業場が元ブランチ ${target} ではない（現在 ${head}）`, 409, `メイン作業場のブランチが ${target} ではない`);
      }
      // 未追跡を含めて汚れていれば拒否
      if ((await git(workspaces.repo, ['status', '--porcelain', '--untracked-files=all'])).trim() !== '') {
        throw new WorkspaceError('メイン作業場に未コミットの変更がある', 409, 'メイン作業場が汚れている（未追跡ファイルを含む）');
      }

      const pending = await changes(ws.path);
      if (pending.length > 0) {
        await stageUnlocked(ws.path, pending.map((c) => c.path));
        await commitUnlocked(ws.path, input.message?.trim() || `採用: ${run.shortName} (${item.kind})`);
      }

      // 既定: ff 可能なら ff、不可なら merge commit
      const m = (await isAncestor(workspaces.repo, 'HEAD', item.branch)) ? 'ff' : 'merge';
      const res = await mergeUnlocked(workspaces.repo, item.branch, m);
      if (!res.ok) throw new WorkspaceError(res.reason, 409, res.reason); // merge 側で中止済み。片付けはしない
      return { mode: m, committed: pending.length > 0 };
    }));
  } catch (e) {
    await runs.release(runId).catch(() => undefined);
    throw e;
  }
  // 3. 確定。merge は済んでいるので予約は解除しない（解除すると別候補が同じ元ブランチへ2つ目を merge できてしまう）。
  //    記録に失敗したら数回再試行し、それでも駄目なら予約を残したままエラーで知らせる。
  let recordError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await runs.markAdopted(runId, item.workspaceId);
      recordError = undefined;
      break;
    } catch (e) {
      recordError = e;
      await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
    }
  }
  if (recordError) {
    const msg = recordError instanceof Error ? recordError.message : String(recordError);
    throw new WorkspaceError(`merge は完了したが採用の記録に失敗した（予約は残してある）: ${msg}`, 500, msg);
  }
  // 片付け対象は予約後の最新の run から取る
  const latest = await runs.get(runId).catch(() => run);

  const removed: string[] = [];
  const kept: AdoptResult['kept'] = [];
  if (input.cleanup) {
    for (const other of latest.items) {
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
  return { mode, committed, removed, kept };
}
