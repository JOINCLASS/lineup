import type { createApi } from './api';
import type { VerifyResult } from '../shared/task';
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

async function confirmed(confirm: Confirm, message: string, run: () => Promise<unknown>): Promise<Outcome> {
  if (!(await confirm(message))) return { ok: false, cancelled: true };
  try {
    await run();
    return { ok: true, href: '/' };
  } catch (e) {
    return fail(e);
  }
}

/** 確認の後に commit・取り込み。失敗時は状態が変わらず、原因を返す */
export const completeTask = (api: Api, id: string, confirm: Confirm) =>
  confirmed(confirm, '変更を Commit して Merge し、完了にしますか？', () => api.taskComplete(id));

/** 確認の後にエージェントを止め、作業場とブランチを破棄する */
export const abortTask = (api: Api, id: string, confirm: Confirm) =>
  confirmed(confirm, 'タスクを Discard しますか？ Workspace とブランチは破棄され、元に戻せません。', () => api.taskAbort(id));
