import type { createApi } from './api';
import { ApiError, RunningError } from './errors';
import type { TerminalInfo } from './types';

type Api = ReturnType<typeof createApi>;

export const terminalPath = (workspaceId: string, termId: string) => `/ws/terminal/${workspaceId}?term=${encodeURIComponent(termId)}`;

/** サーバーが保持する端末を取得する。無いときだけ 1 つ作る（切り替えで作り直さない） */
export async function ensureTerminals(api: Pick<Api, 'terminals' | 'addTerminal'>, workspaceId: string): Promise<TerminalInfo[]> {
  const list = await api.terminals(workspaceId);
  return list.length ? list : [await api.addTerminal(workspaceId)];
}

export const STOP_DELETE_MESSAGE = '稼働中の Agent・Terminal があります。止めて削除しますか？';

/** 作業場を削除する。稼働中で 409 のときは確認し、承認されたら force=stop で止めて削除。削除したら true */
export async function deleteWorkspaceSafely(api: Pick<Api, 'deleteWorkspace'>, id: string, ask: (message: string) => boolean | Promise<boolean>): Promise<boolean> {
  try {
    await api.deleteWorkspace(id);
    return true;
  } catch (e) {
    if (!(e instanceof RunningError)) throw e;
    if (!(await ask(`${e.message}\n${STOP_DELETE_MESSAGE}`))) return false;
    try {
      await api.deleteWorkspace(id, 'stop');
    } catch (err) {
      if (err instanceof ApiError) throw new ApiError(`${err.message}（Terminal は止めていない）`, err.detail);
      throw err;
    }
    return true;
  }
}
