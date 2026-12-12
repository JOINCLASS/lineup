import { elapsed } from '../format';
import { adoptSummary, stateLabel, summarize, canStartRun, validateCounts, type Counts } from '../runsState';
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
  const notInstalled = kinds.filter((k) => !k.installed);
  const setCount = (id: string, n: number) => onChange({ counts: { ...counts, [id]: Math.min(6, Math.max(0, n)) } });
  const total = Object.values(counts).reduce((a, n) => a + (Number.isInteger(n) && n > 0 ? n : 0), 0);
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
        {kinds.filter((k) => k.installed).map((k) => (
          <div key={k.id} className="count-row">
            <span className="count-label">{k.label}</span>
            <button type="button" aria-label={`${k.label} を減らす`} disabled={(counts[k.id] ?? 0) <= 0} onClick={() => setCount(k.id, (counts[k.id] ?? 0) - 1)}>−</button>
            <output aria-label={`${k.label} 本数`}>{counts[k.id] ?? 0}</output>
            <button type="button" aria-label={`${k.label} を増やす`} disabled={(counts[k.id] ?? 0) >= 6} onClick={() => setCount(k.id, (counts[k.id] ?? 0) + 1)}>＋</button>
            <span>本</span>
          </div>
        ))}
        {notInstalled.length > 0 && (
          <details className="not-installed">
            <summary>未導入のエージェント（{notInstalled.length}）</summary>
            <ul>{notInstalled.map((k) => <li key={k.id}>{k.label}（未導入）</li>)}</ul>
          </details>
        )}
        <small>本数（合計 6 まで）</small>
      </fieldset>
      {countError && <p className="error">{countError}</p>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="primary" disabled={busy || !canStartRun(instruction, counts)} onClick={onStart}>{total}本で開始</button>
    </div>
  );
}

export function RunList({ runs }: { runs: RunGroup[] }) {
  return (
    <div className="run-list">
      <h2>並列で試した記録</h2>
      <p><a href="/runs/new">並列で試す</a></p>
      {runs.length === 0 && (
        <div className="empty-guide">
          <p className="empty">並列で試した記録はまだありません</p>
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
              {!run.adopted && <button disabled={busy} onClick={() => onAdopt(i.workspaceId)}>これを採用</button>}
            </li>
          );
        })}
      </ul>
      <label>
        <input type="checkbox" checked={cleanup} disabled={!!run.adopted} onChange={(e) => onCleanup(e.target.checked)} /> 採用後に残りの作業場を片付ける（削除する）
      </label>
      {error && <p className="error">{error}</p>}
      {result && (
        <p>{adoptSummary(result, (id) => run.items.find((x) => x.workspaceId === id)?.branch ?? id)}</p>
      )}
    </div>
  );
}
