import { useState } from 'react';
import { elapsed } from '../format';
import type { CompareCandidate, DiffSideData, RunCompareData, RunFileDiff, VerifyView } from '../types';

const VERIFY_LABEL: Record<VerifyView['state'], string> = { 'not-run': '未実行', running: '実行中', passed: '成功', failed: '失敗' };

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

export function CompareBoard({ data, a, b, files, file, diff, verifying, error, onPick, onFile, onVerify, onAdopt }: {
  data: RunCompareData;
  a?: string;
  b?: string;
  files: string[];
  file?: string;
  diff?: RunFileDiff | null;
  verifying?: boolean;
  error?: string;
  onPick: (side: 'a' | 'b', id: string) => void;
  onFile: (path: string) => void;
  onVerify: (command: string) => void;
  onAdopt: (id: string) => void;
}) {
  const [command, setCommand] = useState(data.verifyCommand ?? '');
  const name = (id?: string) => data.candidates.find((c) => c.id === id)?.branch ?? '未選択';
  const adoptedName = name(data.adopted?.workspaceId);
  const verifyOf = (c: CompareCandidate) => (verifying ? ({ state: 'running' } as VerifyView) : c.verify);
  const col =(c: CompareCandidate) => {
    const adopted = data.adopted?.workspaceId === c.id;
    return (
      <div key={c.id} className={`cand-col${adopted ? ' adopted' : ''}`}>
        <h4>{c.branch} <small>({c.kind})</small></h4>
        {adopted && <span className="badge adopted-badge">採用</span>}
        {data.adopted && !adopted && <p className="meta">採用済み: {adoptedName}</p>}
        <div>
          <label><input type="radio" name="cmp-a" checked={a === c.id} onChange={() => onPick('a', c.id)} /> 左</label>{' '}
          <label><input type="radio" name="cmp-b" checked={b === c.id} onChange={() => onPick('b', c.id)} /> 右</label>
        </div>
        <button type="button" disabled={!!data.adopted} onClick={() => onAdopt(c.id)}>採用</button>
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
      <table className="compare-table">
        <thead>
          <tr>
            <th scope="row">候補</th>
            {data.candidates.map((c) => <th key={c.id} scope="col">{c.branch}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr><th scope="row">所要時間</th>{data.candidates.map((c) => <td key={c.id}>{elapsed(0, c.elapsedMs ?? 0)}</td>)}</tr>
          <tr><th scope="row">検証結果</th>{data.candidates.map((c) => { const v = verifyOf(c); return <td key={c.id} className={`verify verify-${v.state}`}>{VERIFY_LABEL[v.state]}</td>; })}</tr>
          <tr><th scope="row">変更ファイル数</th>{data.candidates.map((c) => <td key={c.id}>{c.changedFiles}</td>)}</tr>
          <tr><th scope="row">行数</th>{data.candidates.map((c) => <td key={c.id}><span className="add">+{c.additions}</span> / <span className="del">−{c.deletions}</span></td>)}</tr>
        </tbody>
      </table>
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
          {diff && (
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
