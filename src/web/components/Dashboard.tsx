import { elapsed, lastLines } from '../format';
import { agentHref } from '../route';
import type { AgentKind, AgentSession, Workspace } from '../types';

const STATUS = { running: '動作中', idle: '入力待ち' } as const;

export function Dashboard({ workspaces, agents, kinds, now }: { workspaces: Workspace[]; agents: AgentSession[]; kinds: AgentKind[]; now: number }) {
  const cells = workspaces.flatMap((w) => agents.filter((a) => a.workspaceId === w.id).map((a) => ({ w, a })));
  if (cells.length === 0) return <p className="empty">動作中のエージェントはありません。サイドバーの「＋」で作業場を作り、エージェントを起動してください</p>;
  return (
    <div className="grid">
      {cells.map(({ w, a }) => {
        const label = kinds.find((k) => k.id === a.kindId)?.label ?? a.kindId;
        const status = a.status === 'exited' ? `終了 (${a.exitCode ?? '?'})` : STATUS[a.status];
        return (
          <a key={a.id} className={`cell ${a.status}`} href={agentHref(a)}>
            <div className="cell-head">
              <strong>{label}</strong>
              <span className="status">{status}</span>
            </div>
            <div className="meta">
              {w.branch} · {elapsed(a.startedAt, now)} · 変更 {w.changedCount}
            </div>
            <pre>{lastLines(a.lastOutput).join('\n')}</pre>
          </a>
        );
      })}
    </div>
  );
}
