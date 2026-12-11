// 画面のエラー表示用の共通処理（未捕捉 Promise 拒否・window error を表示へ回す）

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

/** 削除などで 409（稼働中のエージェント・端末がある） */
export class RunningError extends ApiError {
  constructor(message: string, detail?: string) {
    super(message, detail);
    this.name = 'RunningError';
  }
}

/** 例外から表示用の文字列を作る。API の detail（git の stderr の要点など）があれば続ける */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.detail ? `${e.message}\n${e.detail}` : e.message;
  if (e instanceof Error) return e.message;
  return typeof e === 'string' ? e : '不明なエラー';
}

const BENIGN = /^ResizeObserver loop (limit exceeded|completed with undelivered notifications)/;

type Listener = (ev: Event) => void;
interface Target {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
}

/** 未捕捉の Promise 拒否と error を捕まえ、onError に表示用メッセージを渡す。戻り値で解除 */
export function installGlobalErrorHandlers(target: Target, onError: (message: string) => void): () => void {
  const onRejection: Listener = (ev) => {
    ev.preventDefault();
    onError(errorMessage((ev as Event & { reason?: unknown }).reason));
  };
  const onWindowError: Listener = (ev) => {
    const e = ev as Event & { message?: string; error?: unknown };
    // Monaco・xterm が出す無害な通知は表示しない
    if (e.message && BENIGN.test(e.message)) return;
    onError(e.message || errorMessage(e.error));
  };
  target.addEventListener('unhandledrejection', onRejection);
  target.addEventListener('error', onWindowError);
  return () => {
    target.removeEventListener('unhandledrejection', onRejection);
    target.removeEventListener('error', onWindowError);
  };
}
