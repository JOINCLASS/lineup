import { agentBadge } from '../agentBadge';

export function AgentBadge({ kind }: { kind: string }) {
  const { letter, colorVar } = agentBadge(kind);
  return (
    <span className="agent-badge" style={{ background: `var(${colorVar})` }} title={kind} aria-hidden="true">
      {letter}
    </span>
  );
}
