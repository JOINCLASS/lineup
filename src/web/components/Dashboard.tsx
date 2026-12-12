import { elapsed, lastLines } from '../format';
import { baseLabel } from '../dashboardState';
import { agentHref } from '../route';
import type { AgentKind, AgentSession, Workspace } from '../types';

const STATUS = { running: '動作中', idle: '入力待ち', 'needs-attention': '要対応' } as const;

export function Dashboard({ workspaces, agents, kinds, now }: { workspaces: Workspace[]; agents: AgentSession[]; kinds: AgentKind[]; now: number }) {
  const cells = workspaces.flatMap((w) => agents.filter((a) => a.workspaceId === w.id).map((a) => ({ w, a })));
  const runsLink = (
    <p className="runs-link">
      <a className="runs-cta" href="/runs/new">＋ 並列で試す</a> <a href="/runs">試行の一覧</a>
    </p>
  );
  if (cells.length === 0)
    return (
      <div className="empty-guide">
        {runsLink}
        <p className="empty">動作中のエージェントはありません。次の行動を選んでください</p>
        <ul>
          <li>
            {workspaces.length === 0 ? '作業場がまだありません。' : ''}
            サイドバーの「＋作業場」で<strong>作業場を作成</strong>し、エージェントを起動する
          </li>
          <li>
            <a href="/runs/new">並列で試す</a>（複数の作業場の結果を比べる）
          </li>
        </ul>
      </div>
    );
  return (
    <>
    <div className="grid">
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
              {w.branch} · {elapsed(a.startedAt, now)} · 変更 {w.changedCount} · {baseLabel(w)}
            </div>
            {a.status === 'needs-attention' && a.attentionReason && <p className="attention-reason">{a.attentionReason}</p>}
            <pre>{lastLines(a.lastOutput).join('\n')}</pre>
          </a>
        );
      })}
    </div>
    {runsLink}
    </>
  );
}
