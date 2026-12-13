import type { createApi } from './api';
import { verifyOf, type Task, type VerifyResult } from '../shared/task';
import { errorMessage } from './errors';

type Api = ReturnType<typeof createApi>;
export type Outcome = { ok: true; href?: string } | { ok: false; cancelled?: boolean; error?: string };

const fail = (e: unknown): Outcome => ({ ok: false, error: errorMessage(e) });

/** 追加の指示（空は送らない） */
export async function sendInstruction(api: Api, id: string, text: string): Promise<Outcome> {
  const message = text.trim();
  if (!message) return { ok: false, error: '指示を入力してください' };
  try {
    await api.taskMessage(id, message);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function runVerify(api: Api, id: string): Promise<{ ok: true; result: VerifyResult } | { ok: false; error: string }> {
  try {
    return { ok: true, result: await api.taskVerify(id) };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

type Confirm = (m: string) => boolean | Promise<boolean>;

async function confirmed(confirm: Confirm, messages: string[], run: () => Promise<unknown>): Promise<Outcome> {
  for (const m of messages) if (!(await confirm(m))) return { ok: false, cancelled: true };
  try {
    await run();
    return { ok: true, href: '/' };
  } catch (e) {
    return fail(e);
  }
}

type VerifyTask = Pick<Task, 'id' | 'workspaceId' | 'verifyCommand' | 'verifyResult'> & { changes?: { files: number } };

/** 検証が要るのに不合格・未実行のときの Merge 確認の理由（要らない・合格なら null） */
export function unverifiedReason(task?: VerifyTask): string | null {
  if (!task?.verifyCommand) return null;
  const v = verifyOf(task);
  if (!v) return '検証が未実行です。';
  return v.ok ? null : '検証が不合格です。';
}

/** 確認の後に commit・取り込み。検証が不合格・未実行なら理由つきの確認を重ね、了承したときだけ了承フラグを送る */
export function completeTask(api: Api, id: string, confirm: Confirm, task?: VerifyTask) {
  const reason = unverifiedReason(task);
  const messages = [task?.changes?.files === 0
    ? '変更がありません。Merge しても何も取り込まれず、「変更なしで完了」として記録されます。完了にしますか？'
    : '変更を Commit して Merge し、完了にしますか？'];
  if (reason) messages.push(`${reason}このまま Merge しますか？`);
  return confirmed(confirm, messages, () => api.taskComplete(id, reason ? true : undefined));
}

/** 確認の後にエージェントを止め、作業場とブランチを破棄する。未コミットの変更があれば失われる旨を示して了承を得る */
export function abortTask(api: Api, id: string, confirm: Confirm, opts: { dirty?: boolean } = {}) {
  const message = opts.dirty
    ? 'タスクを Discard しますか？ 未コミットの変更が失われます。Workspace とブランチは破棄され、元に戻せません。'
    : 'タスクを Discard しますか？ Workspace とブランチは破棄され、元に戻せません。';
  return confirmed(confirm, [message], () => api.taskAbort(id, opts.dirty ? true : undefined));
}
