import { elapsed } from '../format';
import { stateLabel, summarize, canStartRun, validateCounts, type Counts } from '../runsState';
import type { AdoptResult, AgentKind, RunGroup } from '../types';

export interface RunForm {
  instruction: string;
  baseBranch: string;
  shortName: string;
  counts: Counts;
  verifyCommand: string;
}

export function RunNew({ kinds, branches, instruction, baseBranch, shortName, counts, verifyCommand, busy, error, onChange, onStart }: RunForm & {
  kinds: AgentKind[];
  branches: string[];
  busy: boolean;
  error: string;
  onChange: (patch: Partial<RunForm>) => void;
  onStart: () => void;
}) {
  const countError = validateCounts(counts);
  return (
    <div className="run-new stack-form">
      <h2>並列で試す</h2>
      <label>
        指示文
        <textarea value={instruction} rows={4} onChange={(e) => onChange({ instruction: e.target.value })} />
      </label>
      <label>
        元ブランチ
        <select value={baseBranch} onChange={(e) => onChange({ baseBranch: e.target.value })}>
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </label>
      <label>
        ブランチ接頭辞（任意）
        <input value={shortName} maxLength={20} onChange={(e) => onChange({ shortName: e.target.value })} />
      </label>
      <label>
        検証コマンド（任意）
        <input value={verifyCommand} placeholder="npm test" onChange={(e) => onChange({ verifyCommand: e.target.value })} />
      </label>
      <fieldset>
        <legend>エージェント種別と本数</legend>
        {kinds.map((k) => (
          <label key={k.id}>
            {k.label}
            {!k.installed && '（未導入）'}{' '}
            <input
              type="number"
              aria-label={`${k.label} 本数`}
              min={0}
              max={6}
              value={counts[k.id] ?? 0}
              disabled={!k.installed}
              onChange={(e) => onChange({ counts: { ...counts, [k.id]: Math.trunc(Number(e.target.value)) || 0 } })}
            />
            本
          </label>
        ))}
        <small>本数（合計 6 まで）</small>
      </fieldset>
      {countError && <p className="error">{countError}</p>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="primary" disabled={busy || !canStartRun(instruction, counts)} onClick={onStart}>開始</button>
    </div>
  );
}

export function RunList({ runs }: { runs: RunGroup[] }) {
  return (
    <div className="run-list">
      <h2>run group</h2>
      <p><a href="/runs/new">並列で試す</a></p>
      {runs.length === 0 && (
        <div className="empty-guide">
          <p className="empty">run group はまだありません</p>
          <p>次の行動: <a href="/runs/new">並列で試す</a> で複数のエージェントに同じ指示を実行させ、結果を比べます。</p>
        </div>
      )}
      <ul>
        {runs.map((r) => (
          <li key={r.id}>
            <a href={`/runs/${encodeURIComponent(r.id)}`}>{r.shortName}</a>{' '}
            <span className="meta">
              {new Date(r.createdAt).toLocaleString('ja-JP')} · 作業場 {r.items.length} · {summarize(r)}
              {r.adopted && ' · 採用済み'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RunDetail({ run, cleanup, busy, error, result, onCleanup, onAdopt }: {
  run: RunGroup;
  cleanup: boolean;
  busy: boolean;
  error: string;
  result: AdoptResult | null;
  onCleanup: (v: boolean) => void;
  onAdopt: (workspaceId: string) => void;
}) {
  const adoptedName = run.items.find((x) => x.workspaceId === run.adopted?.workspaceId)?.branch ?? run.adopted?.workspaceId;
  return (
    <div className="run-detail">
      <h2>{run.shortName}</h2>
      <p className="meta">元ブランチ {run.baseBranch} · {run.instruction}</p>
      {run.adopted && <p className="empty">採用済み（読み取り専用）</p>}
      <ul>
        {run.items.map((i, n) => {
          const isAdopted = run.adopted?.workspaceId === i.workspaceId;
          const other = run.items.find((x) => x.workspaceId !== i.workspaceId);
          return (
            <li key={i.workspaceId}>
              <a href={`/workspaces/${encodeURIComponent(i.workspaceId)}`}>{i.branch}</a>{' '}
              {isAdopted && <><span className="badge adopted-badge">採用</span>{' '}</>}
              {run.adopted && !isAdopted && <><span className="meta">採用済み: {adoptedName}</span>{' '}</>}
              <span className="meta">
                {i.kind} · {stateLabel(i.state ?? '')} · {elapsed(0, i.elapsedMs ?? 0)} · 変更 {i.changedFiles ?? 0} · 差分 {i.diffLines ?? 0} 行
              </span>{' '}
              {other && n === 0 && (
                <a href={`/runs/${encodeURIComponent(run.id)}/compare?left=${encodeURIComponent(i.workspaceId)}&right=${encodeURIComponent(other.workspaceId)}`}>比較</a>
              )}{' '}
              <button disabled={busy || !!run.adopted} onClick={() => onAdopt(i.workspaceId)}>これを採用</button>
            </li>
          );
        })}
      </ul>
      <label>
        <input type="checkbox" checked={cleanup} disabled={!!run.adopted} onChange={(e) => onCleanup(e.target.checked)} /> 採用後に残りの作業場を片付ける（削除する）
      </label>
      {error && <p className="error">{error}</p>}
      {result && (
        <p>採用しました（{result.mode}）。削除 {result.removed.length} 件{result.kept.length > 0 && `、残し ${result.kept.map((k) => `${k.workspaceId}: ${k.reason}`).join(', ')}`}</p>
      )}
    </div>
  );
}
