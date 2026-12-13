import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { durationText, filterRows, pct, tokensCostText, type StatsRow } from '../statsViewState';

type Api = ReturnType<typeof createApi>;

export function StatsView({ rows, kinds, kind, onKind }: { rows: StatsRow[]; kinds: string[]; kind: string; onKind: (k: string) => void }) {
  const shown = filterRows(rows, kind);
  return (
    <section className="stats-view">
      <div className="task-list-head">
        <h2>モデルの実績</h2>
        <a className="button" href="/">ホームへ戻る</a>
      </div>
      <label>種類
        <select name="kind" value={kind} onChange={(e) => onKind(e.target.value)}>
          <option value="">すべて</option>
          {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </label>
      {shown.length === 0 ? (
        <div className="empty-guide">
          <p className="empty">実績がありません。タスクを完了またはやめると、ここに成績が貯まります</p>
        </div>
      ) : (
        <table className="stats-table">
          <thead>
            <tr>
              <th>種類</th><th>Agent</th><th>モデル</th><th>件数</th><th>完了率</th><th>検証合格率</th>
              <th>平均作業時間</th><th>平均追加指示</th><th>平均トークン／費用</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.kind}|${r.agentKind}|${r.model}`}>
                <td>{r.kind}</td>
                <td>{r.agentKind}</td>
                <td>{r.model || 'CLI の既定'}</td>
                <td>
                  {r.count}
                  {r.insufficient && <> <span className="mark stopped">●</span> <span className="insufficient">実績不足</span></>}
                </td>
                <td>{pct(r.completionRate)}</td>
                <td>{pct(r.passRate)}</td>
                <td>{durationText(r.avgDurationMs)}</td>
                <td>{r.avgExtraPrompts == null ? '—' : Math.round(r.avgExtraPrompts * 10) / 10}</td>
                <td>{tokensCostText(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** /stats */
export function Stats({ api }: { api: Api }) {
  const [rows, setRows] = useState<StatsRow[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [kind, setKind] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api.statsModels().then(setRows).catch((e: unknown) => setError(errorMessage(e)));
    api.taskOptions().then((o) => setKinds(o.taskKinds)).catch(() => {});
  }, [api]);
  return (
    <>
      {error && <p className="error">{error}</p>}
      <StatsView rows={rows} kinds={kinds} kind={kind} onKind={setKind} />
    </>
  );
}
