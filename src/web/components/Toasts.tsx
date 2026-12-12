import { useMemo, useState } from 'react';
import { createToastStore, type Toast } from '../toastState';
import { useEvents } from '../useEvents';

export function ToastStack({ toasts }: { toasts: Toast[] }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <strong>{t.kind}</strong> {t.status} · 所要 {t.duration}
          <small> {t.branch}</small>
        </div>
      ))}
    </div>
  );
}

/** 完了イベント（SSE）を受けてトーストを出す。アプリ全体で 1 つ置く */
export function CompletionToasts({ token }: { token?: string }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const store = useMemo(() => createToastStore(setToasts), []);
  useEvents((e) => { if (e.type === 'run-completed') store.push(e.data); }, token);
  return <ToastStack toasts={toasts} />;
}
