// ---- 操作の成功・失敗の通知（監査 項番 5） ----
import { humanizeGitOutput } from './gitOutput';

export const SUCCESS_TTL_MS = 4000;

/** 競合を直した Commit（merge の確定）の成功文。普通の Commit と区別する */
export const MERGE_COMMIT_NOTICE = 'Merge を確定しました';

/** 7 操作の成功文（用語は監査の用語表に合わせる） */
export const SUCCESS = {
  create: 'Workspace を作成しました',
  save: '保存しました',
  commit: 'Commit しました',
  merge: 'Merge しました',
  push: '送信（push）しました',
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
  [/conflict/i, 'Merge で衝突しました'],
  [/Failed to fetch|NetworkError|Load failed/i, 'サーバーに接続できません'],
  [/Body cannot be empty|content-type/i, 'リクエストを処理できませんでした'],
  [/not a git repository/i, 'Git のリポジトリではありません'],
  [/nothing to commit/i, 'Commit する変更がありません'],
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
  // API が要約（error）と実エラー（detail）を分けて返したときは、要約をそのまま見出しにし、実エラーを折りたたむ
  const d = e instanceof Error ? (e as Error & { detail?: string }).detail : undefined;
  if (e instanceof Error && d && /[ぁ-んァ-ヶ一-龠]/.test(e.message)) return { message: e.message, detail: humanizeGitOutput(d) };
  const raw = rawOf(e);
  if (/[ぁ-んァ-ヶ一-龠]/.test(raw)) return { message: raw };
  const message = KNOWN.find(([re]) => re.test(raw))?.[1] ?? '操作に失敗しました';
  return raw ? { message, detail: humanizeGitOutput(raw) } : { message };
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
