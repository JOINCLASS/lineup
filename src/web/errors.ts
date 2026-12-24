// 画面のエラー表示用の共通処理（未捕捉 Promise 拒否・window error を表示へ回す）
import { humanizeGitOutput } from './gitOutput';

export class ApiError extends Error {
  constructor(message: string, public detail?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

/** 保存時の 409（ディスクの版が違う）。現在のディスクの内容と版を持つ */
export class ConflictError extends ApiError {
  constructor(message: string, public content: string, public version: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** merge の衝突（409）。衝突ファイル一覧を持つ */
export class MergeConflictError extends ApiError {
  constructor(message: string, public conflicts: string[]) {
    super(message);
    this.name = 'MergeConflictError';
  }
}

/** merge 先（メイン作業場の現在ブランチ）が作業場の元ブランチと違う（409）。メッセージに両方のブランチ名を含む */
export class BaseBranchMismatchError extends ApiError {
  constructor(message: string) {
    super(message);
    this.name = 'BaseBranchMismatchError';
  }
}

/** 削除などで 409（稼働中のエージェント・端末がある） */
export class RunningError extends ApiError {
  constructor(message: string, detail?: string) {
    super(message, detail);
    this.name = 'RunningError';
  }
}

/** 例外から表示用の文字列を作る。API の detail（git の stderr の要点など）があれば続ける */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return humanizeGitOutput(e.detail ? `${e.message}\n${e.detail}` : e.message);
  if (e instanceof Error) return humanizeGitOutput(e.message);
  return typeof e === 'string' ? humanizeGitOutput(e) : '不明なエラー';
}

const BENIGN = /^ResizeObserver loop (limit exceeded|completed with undelivered notifications)/;

/**
 * 例外の発生元（スタック最上位のフレーム）が monaco の場合だけ Monaco の内部例外とみなす。
 * メッセージ（ファイル名など）や、下位のフレームに monaco が混ざるだけの例外、API エラーは対象外
 */
function isMonacoInternal(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof ApiError || !error.stack) return false;
  const top = error.stack.split('\n').find((l) => /^\s*at\s/.test(l) || /@.+:\d+:\d+/.test(l));
  return !!top && /monaco/i.test(top);
}

type Listener =(ev: Event) => void;
interface Target {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
}

/** 未捕捉の Promise 拒否と error を捕まえ、onError に表示用メッセージを渡す。戻り値で解除 */
export function installGlobalErrorHandlers(target: Target, onError: (message: string) => void): () => void {
  const onRejection: Listener = (ev) => {
    ev.preventDefault();
    const reason = (ev as Event & { reason?: unknown }).reason;
    if (isMonacoInternal(reason)) {
      console.error(reason);
      return;
    }
    onError(errorMessage(reason));
  };
  const onWindowError: Listener = (ev) => {
    const e = ev as Event & { message?: string; error?: unknown };
    // Monaco・xterm が出す無害な通知は表示しない
    if (e.message && BENIGN.test(e.message)) return;
    if (isMonacoInternal(e.error)) {
      console.error(e.error ?? e.message);
      return;
    }
    onError(e.message || errorMessage(e.error));
  };
  target.addEventListener('unhandledrejection', onRejection);
  target.addEventListener('error', onWindowError);
  return () => {
    target.removeEventListener('unhandledrejection', onRejection);
    target.removeEventListener('error', onWindowError);
  };
}
