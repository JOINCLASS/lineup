import { CircleCheck, CircleX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './Button';
import { notify, type Notice } from '../toastState';

/** 同時に出す通知の上限（古いものから外れる） */
export const MAX_VISIBLE = 3;

export function ToastStack({ notices = [], onDismiss }: { notices?: Notice[]; onDismiss?: (id: number) => void }) {
  if (!notices.length) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {notices.slice(-MAX_VISIBLE).map((n) => (
        <div key={`n${n.id}`} className={`toast ${n.kind}`} role={n.kind === 'error' ? 'alert' : 'status'}>
          {n.kind === 'error' ? <CircleX className="icon s-stopped" aria-hidden="true" /> : <CircleCheck className="icon s-done" aria-hidden="true" />}
          <div>
            <div className="tt">{n.message}</div>
            {n.detail && (
              <div className="td">
                <details>
                  <summary>詳細を表示</summary>
                  <pre>{n.detail}</pre>
                </details>
              </div>
            )}
          </div>
          {n.kind === 'error' && (
            <Button variant="icon" aria-label="閉じる" onClick={() => onDismiss?.(n.id)}>
              <X className="icon" aria-hidden="true" />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

/** 操作の通知を受けてトーストを出す。アプリ全体で 1 つ置く */
export function CompletionToasts() {
  const [notices, setNotices] = useState<Notice[]>(notify.list());
  useEffect(() => notify.subscribe(setNotices), []);
  return <ToastStack notices={notices} onDismiss={notify.dismiss} />;
}
