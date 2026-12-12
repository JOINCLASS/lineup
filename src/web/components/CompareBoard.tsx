import { useState, type ComponentType, type ReactNode } from 'react';
import { elapsed } from '../format';
import type { CompareCandidate, DiffSideData, RunCompareData, RunFileDiff, VerifyView } from '../types';

type DiffEditorLike = ComponentType<{ original: string; modified: string; path?: string }>;

const UNKNOWN = '不明';
const VERIFY_LABEL: Record<VerifyView['state'], string> = { 'not-run': '未実行', running: '実行中', passed: '成功', failed: '失敗' };
const sideText = (s: DiffSideData) => (s.exists && !s.omitted ? s.content : '');

function DiffSide({ title, side }: { title: string; side: DiffSideData }) {
  return (
    <div className="compare-col">
      <h4>{title}</h4>
      {!side.exists ? (
        <p className="empty">このファイルは存在しない</p>
      ) : side.omitted ? (
        <p className="error">{side.reason ?? '省略しています'}</p>
      ) : (
        <pre className="diff-text">{side.content}</pre>
      )}
    </div>
  );
}

export function CompareBoard({ data, a, b, files, file, diff, verifying, error, Editor, onPick, onFile, onVerify, onAdopt }: {
  data: RunCompareData;
  a?: string;
  b?: string;
  files: string[];
  file?: string;
  diff?: RunFileDiff | null;
  verifying?: boolean;
  error?: string;
  /** 渡すと左右差分を Monaco で出す（無ければ本文をそのまま並べる） */
  Editor?: DiffEditorLike;
  onPick: (side: 'a' | 'b', id: string) => void;
  onFile: (path: string) => void;
  onVerify: (command: string) => void;
  onAdopt: (id: string) => void;
}) {
  const [command, setCommand] = useState(data.verifyCommand ?? '');
  const name = (id?: string) => data.candidates.find((c) => c.id === id)?.branch ?? '未選択';
  const adoptedName = name(data.adopted?.workspaceId);
  // 採点項目を持たない旧サーバーの応答でも落ちないようにする（不明は「不明」のまま、0 にしない）
  const verifyOf = (c: CompareCandidate) => (verifying ? ({ state: 'running' } as VerifyView) : c.verify);
  const col = (c: CompareCandidate) => {
    const adopted = data.adopted?.workspaceId === c.id;
    const v = verifyOf(c);
    const row = (label: string, value: ReactNode, cls?: string) => (
      <div className="cand-metric">
        <dt>{label}</dt>
        <dd className={cls}>{value}</dd>
      </div>
    );
    return (
      <div key={c.id} className={`cand-col${adopted ? ' adopted' : ''}`}>
        <h4>{c.branch} <small>({c.kind})</small></h4>
        {adopted && <span className="badge adopted-badge">採用</span>}
        {data.adopted && !adopted && <p className="meta">採用済み: {adoptedName}</p>}
        <dl className="cand-metrics">
          {row('総合点', c.score ? c.score.total : UNKNOWN, 'score-total')}
          {row('検証点', c.score ? (c.score.breakdown.verify ?? '検証なし') : UNKNOWN)}
          {row('差分点', c.score ? c.score.breakdown.diff : UNKNOWN)}
          {row('LLM 点（別項目）', c.score?.llm ? `${c.score.llm.score}（${c.score.llm.kind}）` : '審査なし')}
          {row('理由', c.score ? <ul className="score-reasons">{c.score.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul> : UNKNOWN)}
          {row('所要時間', c.durationMs == null ? elapsed(0, c.elapsedMs ?? 0) : elapsed(0, c.durationMs))}
          {row('トークン', c.tokens == null ? UNKNOWN : c.tokens.toLocaleString('en-US'))}
          {row('費用', c.costUsd == null ? UNKNOWN : `$${c.costUsd}`)}
          {row('検証結果', VERIFY_LABEL[v.state], `verify verify-${v.state}`)}
          {row('変更ファイル数', c.changedFiles)}
          {row('行数', <><span className="add">+{c.additions}</span> / <span className="del">−{c.deletions}</span></>)}
        </dl>
        <div className="cand-actions">
          <button type="button" aria-pressed={a === c.id} onClick={() => onPick('a', c.id)}>左に表示</button>
          <button type="button" aria-pressed={b === c.id} onClick={() => onPick('b', c.id)}>右に表示</button>
          {!data.adopted && <button type="button" onClick={() => onAdopt(c.id)}>採用</button>}
        </div>
      </div>
    );
  };
  return (
    <div className="compare-page">
      <h2>比較（元ブランチ: {data.baseBranch}）</h2>
      {error && <p className="error">{error}</p>}
      <div className="verify-form">
        <input value={command} placeholder="検証コマンド（例: npm test）" onChange={(e) => setCommand(e.target.value)} />
        <button type="button" disabled={verifying} onClick={() => onVerify(command)}>検証を実行</button>
      </div>
      <div className="cand-row">{data.candidates.map(col)}</div>
      {a && b && (
        <>
          <h3>ファイル差分</h3>
          <ul className="compare-files">
            {files.map((f) => (
              <li key={f} className={f === file ? 'selected' : ''} onClick={() => onFile(f)}>{f}</li>
            ))}
            {!files.length && <li className="empty">変更ファイルなし</li>}
          </ul>
          {diff && Editor && (
            <div className="compare-diff">
              <div className="diff-title">{name(a)} ⇄ {name(b)}</div>
              <div className="diff-body"><Editor original={sideText(diff.a)} modified={sideText(diff.b)} path={`run:${file}`} /></div>
            </div>
          )}
          {diff && !Editor && (
            <div className="compare-lists">
              <DiffSide title={name(a)} side={diff.a} />
              <DiffSide title={name(b)} side={diff.b} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
