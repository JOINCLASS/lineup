import { lastLines } from '../format';
import { elapsedText } from '../../shared/format';
import { baseLabel } from '../dashboardState';
import { agentHref } from '../route';
import type { AgentKind, AgentSession, Workspace } from '../types';

const STATUS = { running: '動作中', idle: '入力待ち', 'needs-attention': '要対応' } as const;

export function Dashboard({ workspaces, agents, kinds, now, onAdd, embedded }: { workspaces: Workspace[]; agents: AgentSession[]; kinds: AgentKind[]; now: number; onAdd?: () => void; embedded?: boolean }) {
  const cells = workspaces.flatMap((w) => agents.filter((a) => a.workspaceId === w.id).map((a) => ({ w, a })));
  // embedded: 上の帯・空の状態・New workspace は WorkspacesView が持つので、動いている Agent の一覧だけを出す
  if (cells.length === 0 && embedded) return null;
  if (cells.length === 0)
    return (
      <div className="empty-guide">
        <p className="term-empty">Agent は動いていません</p>
        <ul>
          <li>
            {workspaces.length === 0 ? 'Workspace がまだありません。' : ''}
            「New workspace」で<strong>Workspace を作成</strong>し、Agent を起動する
          </li>
        </ul>
        <button type="button" className="btn secondary" onClick={onAdd}>New workspace</button>
      </div>
    );
  return (
    <div className="grid">
      {!embedded && <div><button type="button" className="btn secondary" onClick={onAdd}>New workspace</button></div>}
      {cells.map(({ w, a }) => {
        const label = kinds.find((k) => k.id === a.kindId)?.label ?? a.kindId;
        const status = a.status === 'exited' ? `終了 (${a.exitCode ?? '?'})` : STATUS[a.status];
        return (
          <a key={a.id} className={`cell ${a.status}`} href={agentHref(a)}>
            <div className="cell-head">
              <strong>{label}</strong>
              <span className="status">
                {a.status !== 'running' && <span className={`mark ${a.status}`}>●</span>} {status}
              </span>
            </div>
            <div className="meta">
              {w.branch} · {elapsedText(now - a.startedAt)} · 変更 {w.changedCount} · {baseLabel(w)}
            </div>
            {a.status === 'needs-attention' && a.attentionReason && <p className="attention-reason">{a.attentionReason}</p>}
            <pre>{lastLines(a.lastOutput).join('\n')}</pre>
          </a>
        );
      })}
    </div>
  );
}
