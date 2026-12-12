import { useEffect, useRef } from 'react';
import type { RunCompletedData } from '../shared/runCompletion';

export type WorkbenchEvent =
  | { type: 'agent-state'; data: { id: string; state: string } }
  | { type: 'files-changed'; data: { workspaceId: string; paths?: string[] } }
  | { type: 'workspace-added'; data: { id: string } }
  | { type: 'workspace-removed'; data: { id: string } }
  | { type: 'run-completed'; data: RunCompletedData };

const TYPES = ['agent-state', 'files-changed', 'workspace-added', 'workspace-removed', 'run-completed'] as const;

/** /api/events を購読する。戻り値で購読を解除（接続を閉じる） */
export function connectEvents(
  onEvent: (e: WorkbenchEvent) => void,
  token?: string,
  ES: typeof EventSource = EventSource,
): () => void {
  const es = new ES('/api/events' + (token ? `?token=${encodeURIComponent(token)}` : ''));
  for (const type of TYPES) {
    es.addEventListener(type, (m) => {
      try {
        onEvent({ type, data: JSON.parse((m as MessageEvent).data) } as WorkbenchEvent);
      } catch {
        /* 壊れたイベントは捨てる */
      }
    });
  }
  return () => es.close();
}

/** イベントのたびに最新の handler を呼ぶ共通フック */
export function useEvents(handler: (e: WorkbenchEvent) => void, token?: string) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    return connectEvents((e) => ref.current(e), token);
  }, [token]);
}
