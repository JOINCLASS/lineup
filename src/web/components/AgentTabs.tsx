import type { ReactNode } from 'react';
import { Bot, Square, X } from 'lucide-react';
import { IconButton } from './IconButton';
import type { AgentKind, AgentSession } from '../types';

const label = (a: AgentSession) => (a.status === 'running' ? '動作中' : a.status === 'idle' ? '入力待ち' : a.status === 'needs-attention' ? '要対応' : `終了(${a.exitCode ?? '?'})`);

/** 下の帯（設計 9.9 の Terminal の帯 40px）: Terminal と Agent のタブ、右に「Agent を起動」。active が null のものは Terminal */
export function AgentTabs({ agents, kinds = [], active, onSelect, onStop, onClose, onLaunch, terminalTabs }: {
  /** 渡すと既定の「Terminal」タブの代わりに表示する（複数 Terminal のタブ） */
  terminalTabs?: ReactNode;
  agents: AgentSession[];
  /** 種別の表示名の引き当て（無ければ種別 ID） */
  kinds?: AgentKind[];
  active: string | null;
  onSelect: (id: string | null) => void;
  onStop: (id: string) => void;
  /** 終了した Agent のタブを閉じる */
  onClose?: (id: string) => void;
  onLaunch: () => void;
}) {
  return (
    <div className="agent-tabs">
      <div className="tab-strip">
        {terminalTabs ?? <button type="button" className={active === null ? 'tab tabbtn on' : 'tab tabbtn'} aria-current={active === null ? 'true' : undefined} onClick={() => onSelect(null)}>Terminal</button>}
        {agents.map((a) => (
          <span key={a.id} className={a.id === active ? 'tab tabbtn on' : 'tab tabbtn'}>
            <button type="button" className="tab-label" aria-current={a.id === active ? 'true' : undefined} onClick={() => onSelect(a.id)}>
              {kinds.find((k) => k.id === a.kindId)?.label ?? a.kindId} <span className={`tab-dot ${a.status}`}>●</span> {label(a)}
              {a.status === 'needs-attention' && a.attentionReason && <span className="attention-reason"> {a.attentionReason}</span>}
            </button>
            {a.status === 'exited' ? (
              <IconButton className="x" label="閉じる" icon={X} onClick={() => onClose?.(a.id)} />
            ) : (
              <IconButton className="x" label="停止" icon={Square} onClick={() => onStop(a.id)} />
            )}
          </span>
        ))}
      </div>
      <button type="button" className="btn ghost sm launch-btn" onClick={onLaunch}><Bot className="icon-sm" aria-hidden="true" />Agent を起動</button>
    </div>
  );
}
