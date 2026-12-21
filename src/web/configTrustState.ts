import type { createApi } from './api';
import { CONFIG_UNREADABLE_BLOCKED, CONFIG_UNREADABLE_FALLBACK } from '../shared/configUnreadable';
import type { TrustStatus } from './types';

type Api = ReturnType<typeof createApi>;

/** 設定が承認を要し、まだ承認されていないときだけダイアログを出す */
export function needsApproval(s: TrustStatus | null): s is TrustStatus {
  return !!s && s.required && !s.approved && !!s.hash;
}

/** 設定が読めないときの帯・承認画面の文言。読めるとき（または不明）は null */
export function unreadableMessage(s: TrustStatus | null): string | null {
  if (!s?.unreadable) return null;
  return s.previousContent ? CONFIG_UNREADABLE_FALLBACK : CONFIG_UNREADABLE_BLOCKED;
}

/** GET で見たハッシュを承認する（設定が変わっていれば API が 409 を返す） */
export function approveTrust(api: Api, s: TrustStatus): Promise<TrustStatus> {
  return api.approveConfigTrust(s.hash as string);
}

/** 承認後は設定が変わりうるので、入力欄の「Agent n / 上限」の上限を取り直す（再読み込み不要） */
export async function reloadLimit(api: Api, setLimit: (n: number) => void): Promise<void> {
  try {
    setLimit((await api.taskOptions()).maxConcurrentTasks);
  } catch {
    /* 取れなければ今の値のまま */
  }
}

/** トークンを保存するかを設定 API に送り、サーバーが反映した値を返す（トークン自体は扱わない） */
export async function setTokenPersist(api: Api, persistToken: boolean): Promise<boolean> {
  return (await api.setSettings({ persistToken })).persistToken;
}

/** 拒否は API を呼ばず閉じるだけ（未承認のまま既定の種別のみ使える） */
export function rejectTrust(close: () => void): void {
  close();
}
