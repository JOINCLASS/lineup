import type { ReactNode } from 'react';
import type { AgentSession } from '../types';

const label = (a: AgentSession) => (a.status === 'running' ? '動作中' : a.status === 'idle' ? '入力待ち' : `終了(${a.exitCode ?? '?'})`);

/** 下部の端末タブ。active が null のものはシェル端末。 */
export function AgentTabs({ agents, active, onSelect, onStop, onLaunch, terminalTabs }: {
  /** 渡すと既定の「端末」タブの代わりに表示する（複数端末タブ） */
  terminalTabs?: ReactNode;
  agents: AgentSession[];
  active: string | null;
  onSelect: (id: string | null) => void;
  onStop: (id: string) => void;
  onLaunch: () => void;
}) {
  return (
    <div className="agent-tabs">
      {terminalTabs ?? <button type="button" className={active === null ? 'ghost tab active' : 'ghost tab'} aria-current={active === null ? 'true' : undefined} onClick={() => onSelect(null)}>端末</button>}
      {agents.map((a) => (
        <span key={a.id} className={a.id === active ? 'tab active' : 'tab'}>
          <button type="button" className="ghost" aria-current={a.id === active ? 'true' : undefined} onClick={() => onSelect(a.id)}>{`${a.kindId} · ${label(a)}`}</button>{' '}
          <button type="button" className="danger" disabled={a.status === 'exited'} onClick={() => onStop(a.id)}>停止</button>
        </span>
      ))}
      <button type="button" onClick={onLaunch}>＋エージェント</button>
    </div>
  );
}
