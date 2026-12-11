import type { AgentSession, Workspace } from './types';

export interface Transition {
  id: string;
  status: 'idle' | 'exited';
  kindId: string;
}

/** 直前の状態から idle・exited に変わったものだけを返す（初回は通知しない） */
export function agentTransitions(prev: Map<string, string>, agents: AgentSession[]): Transition[] {
  const out: Transition[] = [];
  for (const a of agents) {
    const before = prev.get(a.id);
    if (before && before !== a.status && (a.status === 'idle' || a.status === 'exited')) out.push({ id: a.id, status: a.status, kindId: a.kindId });
  }
  return out;
}

interface NotificationLike {
  new (title: string, options?: { body?: string }): unknown;
  permission?: string;
}

/** Electron（Chromium）の Notification で OS 通知を出す */
export function notifyTransitions(ts: Transition[], N: NotificationLike | undefined = typeof Notification === 'undefined' ? undefined : Notification): void {
  if (!N || N.permission === 'denied') return;
  for (const t of ts) {
    const title = t.status === 'idle' ? `入力待ち: ${t.kindId}` : `終了: ${t.kindId}`;
    try {
      new N(title, { body: 'AI Workbench' });
    } catch {
      /* 通知できない環境では無視 */
    }
  }
}

/** 基準ブランチとの差の表示。基準なしは理由を出して数を出さない。detached は sha */
export function baseLabel(w: Workspace): string {
  if (w.detached) return `detached ${w.sha ?? ''}`.trim();
  if (w.ahead === null || w.behind === null || w.baseReason) return `基準なし${w.baseReason ? `: ${w.baseReason}` : ''}`;
  return `↑${w.ahead} ↓${w.behind}${w.baseBranch ? ` (${w.baseBranch})` : ''}`;
}
