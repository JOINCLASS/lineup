import type { ReactNode } from 'react';
import type { AgentKind, AgentSession } from '../types';

const label = (a: AgentSession) => (a.status === 'running' ? '動作中' : a.status === 'idle' ? '入力待ち' : a.status === 'needs-attention' ? '要対応' : `終了(${a.exitCode ?? '?'})`);

/** 下部の端末タブ。active が null のものはシェル端末。 */
export function AgentTabs({ agents, kinds = [], active, onSelect, onStop, onClose, onLaunch, terminalTabs }: {
  /** 渡すと既定の「端末」タブの代わりに表示する（複数端末タブ） */
  terminalTabs?: ReactNode;
  agents: AgentSession[];
  /** 種別の表示名の引き当て（無ければ種別 ID） */
  kinds?: AgentKind[];
  active: string | null;
  onSelect: (id: string | null) => void;
  onStop: (id: string) => void;
  /** 終了したエージェントのタブを閉じる */
  onClose?: (id: string) => void;
  onLaunch: () => void;
}) {
  return (
    <div className="agent-tabs">
      {terminalTabs ?? <button type="button" className={active === null ? 'ghost tab active' : 'ghost tab'} aria-current={active === null ? 'true' : undefined} onClick={() => onSelect(null)}>Terminal</button>}
      {agents.map((a) => (
        <span key={a.id} className={a.id === active ? 'tab active' : 'tab'}>
          <button type="button" className="ghost" aria-current={a.id === active ? 'true' : undefined} onClick={() => onSelect(a.id)}>
            {kinds.find((k) => k.id === a.kindId)?.label ?? a.kindId} <span className={`tab-dot ${a.status}`}>●</span> {label(a)}
            {a.status === 'needs-attention' && a.attentionReason && <span className="attention-reason"> {a.attentionReason}</span>}
          </button>
          {a.status === 'exited' ? (
            <button type="button" className="ghost tab-x" aria-label="閉じる" onClick={() => onClose?.(a.id)}>×</button>
          ) : (
            <button type="button" className="ghost tab-x" aria-label="停止" onClick={() => onStop(a.id)}>■</button>
          )}
        </span>
      ))}
      {agents.length === 0 ? (
        <button type="button" className="primary" onClick={onLaunch}>エージェントを起動</button>
      ) : (
        <button type="button" onClick={onLaunch}>＋エージェント</button>
      )}
    </div>
  );
}
