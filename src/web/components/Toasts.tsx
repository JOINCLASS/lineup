import { useEffect, useMemo, useState } from 'react';
import { createToastStore, notify, type Notice, type Toast } from '../toastState';
import { useEvents } from '../useEvents';

/** 同時に出す通知の上限（古いものから外れる） */
export const MAX_VISIBLE = 3;

export function ToastStack({ toasts, notices = [], onDismiss }: { toasts: Toast[]; notices?: Notice[]; onDismiss?: (id: number) => void }) {
  if (!toasts.length && !notices.length) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" role="status">
          <strong>{t.kind}</strong> {t.status} · 所要 {t.duration}
          <small> {t.branch}</small>
        </div>
      ))}
      {notices.slice(-MAX_VISIBLE).map((n) => (
        <div key={`n${n.id}`} className={`toast ${n.kind}`} role={n.kind === 'error' ? 'alert' : 'status'}>
          <span>{n.message}</span>
          {n.detail && (
            <details>
              <summary>詳細を表示</summary>
              <pre>{n.detail}</pre>
            </details>
          )}
          {n.kind === 'error' && (
            <button type="button" className="ghost" onClick={() => onDismiss?.(n.id)}>
              閉じる
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** 完了イベント（SSE）と操作の通知を受けてトーストを出す。アプリ全体で 1 つ置く */
export function CompletionToasts({ token }: { token?: string }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notices, setNotices] = useState<Notice[]>(notify.list());
  const store = useMemo(() => createToastStore(setToasts), []);
  useEffect(() => notify.subscribe(setNotices), []);
  useEvents((e) => { if (e.type === 'run-completed') store.push(e.data); }, token);
  return <ToastStack toasts={toasts} notices={notices} onDismiss={notify.dismiss} />;
}
