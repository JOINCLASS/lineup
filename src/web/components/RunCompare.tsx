import { BASE, type SideDiff } from '../compareState';
import type { RunGroup } from '../types';

const lineClass = (l: string) => (/^(\+\+\+|---)/.test(l) ? 'meta' : l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : '');

function Side({ title, diff, isBase }: { title: string; diff?: SideDiff | null; isBase: boolean }) {
  return (
    <div className="compare-col">
      <h4>{title}</h4>
      {diff?.truncated && <p className="error">差分が大きいため省略しています</p>}
      {isBase ? (
        <p className="empty">元ブランチ（比較の基準）</p>
      ) : !diff ? (
        <p className="empty">読み込み中…</p>
      ) : diff.text.trim() === '' ? (
        <p className="empty">変更なし</p>
      ) : (
        <pre className="diff-text">
          {diff.text.split('\n').map((l, i) => <div key={i} className={lineClass(l)}>{l}</div>)}
        </pre>
      )}
    </div>
  );
}

export function RunCompare({ run, left, right, leftDiff, rightDiff, onChange }: {
  run: RunGroup;
  left?: string;
  right?: string;
  leftDiff?: SideDiff | null;
  rightDiff?: SideDiff | null;
  onChange: (side: 'left' | 'right', value: string) => void;
}) {
  const label = (v?: string) => (v === BASE ? `元ブランチ (${run.baseBranch})` : run.items.find((i) => i.workspaceId === v)?.branch ?? '未選択');
  const sel = (side: 'left' | 'right', value?: string) => (
    <select value={value ?? ''} onChange={(e) => onChange(side, e.target.value)}>
      <option value="">対象を選択</option>
      <option value={BASE}>元ブランチ ({run.baseBranch})</option>
      {run.items.map((i) => <option key={i.workspaceId} value={i.workspaceId}>{i.branch}</option>)}
    </select>
  );
  return (
    <div className="compare-page">
      <h2>比較: {run.shortName}</h2>
      <p><a href={`/runs/${encodeURIComponent(run.id)}`}>グループに戻る</a></p>
      <div className="compare-select">{sel('left', left)}<span>⇄</span>{sel('right', right)}</div>
      <div className="compare-lists">
        <Side title={label(left)} diff={leftDiff} isBase={left === BASE} />
        <Side title={label(right)} diff={rightDiff} isBase={right === BASE} />
      </div>
    </div>
  );
}
