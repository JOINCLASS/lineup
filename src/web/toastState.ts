import type { RunCompletedData } from '../shared/runCompletion';
import { elapsed } from './format';

export const TOAST_TTL_MS = 6000;

export interface Toast {
  id: number;
  kind: string;
  branch: string;
  status: string;
  duration: string;
}

export const toastOf = (d: RunCompletedData, id: number): Toast => ({
  id,
  kind: d.kind,
  branch: d.branch,
  status: d.state === 'exited' ? `終了${d.exitCode == null ? '' : `（コード ${d.exitCode}）`}` : String(d.state),
  duration: elapsed(0, d.durationMs),
});

/** 完了イベントごとに 1 件ずつトーストを積み、一定時間で自動で消す */
export function createToastStore(onChange: (toasts: Toast[]) => void, ttlMs = TOAST_TTL_MS) {
  let toasts: Toast[] = [];
  let seq = 0;
  const set = (t: Toast[]) => { toasts = t; onChange(toasts); };
  return {
    list: () => toasts,
    push(d: RunCompletedData) {
      const t = toastOf(d, ++seq);
      set([...toasts, t]);
      setTimeout(() => set(toasts.filter((x) => x.id !== t.id)), ttlMs);
    },
  };
}

// ---- 操作の成功・失敗の通知（監査 項番 5） ----

export const SUCCESS_TTL_MS = 4000;

/** 7 操作の成功文（用語は監査の用語表に合わせる） */
export const SUCCESS = {
  create: '作業場を作成しました',
  save: '保存しました',
  commit: 'コミットしました',
  merge: '元ブランチへ取り込みました',
  push: '送信（push）しました',
  adopt: '採用しました',
  delete: '削除しました',
} as const;

export interface Notice {
  id: number;
  kind: 'success' | 'error';
  message: string;
  /** 失敗の生の文（「詳細を表示」を開くまで出さない） */
  detail?: string;
}

const KNOWN: Array<[RegExp, string]> = [
  [/conflict/i, '取り込みで衝突しました'],
  [/Failed to fetch|NetworkError|Load failed/i, 'サーバーに接続できません'],
  [/Body cannot be empty|content-type/i, 'リクエストを処理できませんでした'],
  [/not a git repository/i, 'Git のリポジトリではありません'],
  [/nothing to commit/i, 'コミットする変更がありません'],
];

const rawOf = (e: unknown): string => {
  if (e instanceof Error) {
    const detail = (e as Error & { detail?: string }).detail;
    return detail ? `${e.message}\n${detail}` : e.message;
  }
  return typeof e === 'string' ? e : '';
};

/** 例外を日本語の要約と、折りたたむ生の文に分ける。日本語を含む文はそのまま要約にする */
export function summarizeError(e: unknown): { message: string; detail?: string } {
  const raw = rawOf(e);
  if (/[ぁ-んァ-ヶ一-龠]/.test(raw)) return { message: raw };
  const message = KNOWN.find(([re]) => re.test(raw))?.[1] ?? '操作に失敗しました';
  return raw ? { message, detail: raw } : { message };
}

/** 通知の保管庫。成功は 4 秒で消え、失敗は閉じるまで残る */
export function createNotifier(successTtlMs = SUCCESS_TTL_MS) {
  let list: Notice[] = [];
  let seq = 0;
  const subs = new Set<(l: Notice[]) => void>();
  const set = (l: Notice[]) => {
    list = l;
    subs.forEach((f) => f(list));
  };
  const dismiss = (id: number) => set(list.filter((n) => n.id !== id));
  const add = (n: Omit<Notice, 'id'>) => {
    const notice = { ...n, id: ++seq };
    set([...list, notice]);
    if (n.kind === 'success') setTimeout(() => dismiss(notice.id), successTtlMs);
  };
  return {
    list: () => list,
    dismiss,
    subscribe(f: (l: Notice[]) => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    success: (message: string) => add({ kind: 'success', message }),
    error: (e: unknown) => add({ kind: 'error', ...summarizeError(e) }),
  };
}

/** アプリ全体で 1 つ */
export const notify = createNotifier();
