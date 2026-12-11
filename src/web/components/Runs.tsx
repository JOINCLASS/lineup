import { elapsed } from '../format';
import { stateLabel, summarize, canStartRun } from '../runsState';
import type { AdoptResult, AgentKind, RunGroup } from '../types';

export interface RunForm {
  instruction: string;
  baseBranch: string;
  shortName: string;
  selected: string[];
}

export function RunNew({ kinds, branches, instruction, baseBranch, shortName, selected, busy, error, onChange, onStart }: RunForm & {
  kinds: AgentKind[];
  branches: string[];
  busy: boolean;
  error: string;
  onChange: (patch: Partial<RunForm>) => void;
  onStart: () => void;
}) {
  const toggle = (id: string) => onChange({ selected: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id] });
  return (
    <div className="run-new">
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
        短い名前（任意）
        <input value={shortName} maxLength={20} onChange={(e) => onChange({ shortName: e.target.value })} />
      </label>
      <fieldset>
        <legend>エージェント種別</legend>
        {kinds.map((k) => (
          <label key={k.id}>
            <input type="checkbox" checked={selected.includes(k.id)} disabled={!k.installed} onChange={() => toggle(k.id)} /> {k.label}
            {!k.installed && '（未導入）'}
          </label>
        ))}
      </fieldset>
      {error && <p className="error">{error}</p>}
      <button disabled={busy || !canStartRun(instruction, selected)} onClick={onStart}>開始</button>
    </div>
  );
}

export function RunList({ runs }: { runs: RunGroup[] }) {
  return (
    <div className="run-list">
      <h2>run group</h2>
      <p><a href="/runs/new">並列で試す</a></p>
      {runs.length === 0 && <p className="empty">run group はまだありません</p>}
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
  return (
    <div className="run-detail">
      <h2>{run.shortName}</h2>
      <p className="meta">元ブランチ {run.baseBranch} · {run.instruction}</p>
      {run.adopted && <p className="empty">採用済み（読み取り専用）</p>}
      <ul>
        {run.items.map((i, n) => {
          const other = run.items.find((x) => x.workspaceId !== i.workspaceId);
          return (
            <li key={i.workspaceId}>
              <a href={`/workspaces/${encodeURIComponent(i.workspaceId)}`}>{i.branch}</a>{' '}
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
