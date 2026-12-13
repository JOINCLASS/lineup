import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { Chip } from './Chip';
import { Select } from './Select';
import { durationText, filterRows, pct, recommendLine, tokensCostText, type RecommendResult, type StatsRow } from '../statsViewState';

type Api = ReturnType<typeof createApi>;
export type KindRecommend = { kind: string; result: RecommendResult };

const modelLabel = (_agent: string, model: string) => model || 'CLI の既定';

/** 全体の数字（件数は行の合計、率は件数で重みづけ） */
function overall(rows: StatsRow[]) {
  const count = rows.reduce((a, r) => a + r.count, 0);
  const weighted = (f: (r: StatsRow) => number | null) => {
    const xs = rows.flatMap((r) => { const v = f(r); return v == null ? [] : [{ v, w: r.count }]; });
    const w = xs.reduce((a, x) => a + x.w, 0);
    return w ? xs.reduce((a, x) => a + x.v * x.w, 0) / w : null;
  };
  return { count, completion: weighted((r) => r.completionRate), pass: weighted((r) => r.passRate), duration: weighted((r) => r.avgDurationMs) };
}

/** 費用（横）と合格率（縦）の散布図。費用か合格率が無い行は描けない */
function Scatter({ rows }: { rows: StatsRow[] }) {
  const pts = rows.filter((r) => r.avgCost && r.passRate != null);
  const W = 480, H = 240, P = 36;
  const max = Math.max(0.0001, ...pts.map((r) => r.avgCost!.amount));
  const x = (v: number) => P + (v / max) * (W - P * 2);
  const y = (v: number) => H - P - v * (H - P * 2);
  return (
    <figure className="scatter-wrap">
      <figcaption>費用と合格率（左上ほど安くて通る）</figcaption>
      <svg className="scatter" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="費用と検証合格率の散布図">
        <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="currentColor" opacity="0.4" />
        <line x1={P} y1={P} x2={P} y2={H - P} stroke="currentColor" opacity="0.4" />
        <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="currentColor">平均費用（{pts[0]?.avgCost?.currency ?? 'USD'}）</text>
        <text x={4} y={P} fontSize="11" fill="currentColor">100%</text>
        <text x={4} y={H - P} fontSize="11" fill="currentColor">0%</text>
        {pts.map((r) => (
          <circle key={`${r.kind}|${r.agentKind}|${r.model}`} cx={x(r.avgCost!.amount)} cy={y(r.passRate!)} r={5} fill="var(--accent, #4c8dff)">
            <title>{`${r.agentKind} / ${modelLabel(r.agentKind, r.model)}: 費用 ${Math.round(r.avgCost!.amount * 100) / 100}・合格率 ${pct(r.passRate)}`}</title>
          </circle>
        ))}
      </svg>
      {pts.length === 0 && <p className="empty">費用と合格率が揃った実績がまだありません</p>}
    </figure>
  );
}

export function StatsView({ rows, kinds, kind, onKind, recommends = [] }: { rows: StatsRow[]; kinds: string[]; kind: string; onKind: (k: string) => void; recommends?: KindRecommend[] }) {
  const shown = filterRows(rows, kind);
  const o = overall(rows);
  return (
    <section className="stats-view">
      <div className="task-list-head">
        <h2>Stats</h2>
        <a className="button" href="/">ホームへ戻る</a>
      </div>
      <h3>全体</h3>
      <dl className="stats-overall">
        <div><dt>件数</dt><dd>{o.count}</dd></div>
        <div><dt>完了率</dt><dd>{pct(o.completion)}</dd></div>
        <div><dt>検証合格率</dt><dd>{pct(o.pass)}</dd></div>
        <div><dt>平均作業時間</dt><dd>{durationText(o.duration)}</dd></div>
      </dl>
      <h3>種類ごとの推奨</h3>
      {recommends.length === 0 ? (
        <p className="empty">推奨を出せる実績がまだありません</p>
      ) : (
        <ul className="stats-recs">
          {recommends.map(({ kind: k, result }) => (
            <li key={k}>
              <strong>{k}</strong> {recommendLine(result, modelLabel)}
              {result.excluded && result.excluded.length > 0 && (
                <ul className="stats-excluded">
                  {result.excluded.map((e) => (
                    <li key={`${e.agentKind}|${e.model}`}>
                      <Chip tone="danger">除外</Chip> {e.agentKind} / {modelLabel(e.agentKind, e.model)}: {e.reason}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <Scatter rows={rows} />
      <h3>組み合わせ</h3>
      <label>種類
        <Select name="kind" value={kind} onChange={onKind} options={[{ value: '', label: 'すべて' }, ...kinds.map((k) => ({ value: k, label: k }))]} />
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
  const [recs, setRecs] = useState<KindRecommend[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api.statsModels().then(setRows).catch((e: unknown) => setError(errorMessage(e)));
    api.taskOptions()
      .then(async (o) => {
        setKinds(o.taskKinds);
        const rs = await Promise.all(o.taskKinds.map((k) => api.statsRecommend(k).then((result) => ({ kind: k, result })).catch(() => null)));
        setRecs(rs.filter((x): x is KindRecommend => x !== null));
      })
      .catch(() => {});
  }, [api]);
  return (
    <>
      {error && <p className="error">{error}</p>}
      <StatsView rows={rows} kinds={kinds} kind={kind} onKind={setKind} recommends={recs} />
    </>
  );
}
