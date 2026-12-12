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
