import type { ComponentType } from 'react';
import type { CompareFile, CompareResult, Workspace } from '../types';

type DiffEditorLike = ComponentType<{ original: string; modified: string; path?: string }>;

export function ComparePage({ workspaces, left, right, result, file, selected, onSelectWorkspaces, onSelectFile, Editor }: {
  workspaces: Workspace[];
  left?: string;
  right?: string;
  result?: CompareResult | null;
  file?: CompareFile | null;
  selected?: string | null;
  onSelectWorkspaces: (left: string, right: string) => void;
  onSelectFile: (path: string) => void;
  Editor: DiffEditorLike;
}) {
  const sel = (value: string | undefined, onChange: (v: string) => void) => (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">作業場を選択</option>
      {workspaces.map((w) => <option key={w.id} value={w.id}>{w.branch}</option>)}
    </select>
  );
  const list = (title: string, items: { status: string; path: string }[]) => (
    <div className="compare-col">
      <h4>{title}</h4>
      <ul>
        {items.map((c) => (
          <li key={c.path} className={c.path === selected ? 'selected' : ''} onClick={() => onSelectFile(c.path)}>
            <span className="status">{c.status}</span> {c.path}
          </li>
        ))}
        {!items.length && <li className="empty">変更なし</li>}
      </ul>
    </div>
  );
  return (
    <div className="compare-page">
      <h2>比較</h2>
      <div className="compare-select">
        {sel(left, (v) => onSelectWorkspaces(v, right ?? ''))}
        <span>⇄</span>
        {sel(right, (v) => onSelectWorkspaces(left ?? '', v))}
        {result && <span className="meta">merge-base: {result.base.slice(0, 8)}</span>}
      </div>
      {workspaces.length < 2 && (
        <p className="empty-guide">
          比較には作業場が 2 つ必要です。<a href="/">ダッシュボード</a>で<strong>作業場を作成</strong>するか、<a href="/runs/new">並列で試す</a>で作ってください。
        </p>
      )}
      <h3>変更ファイル（merge-base から）</h3>
      {result ? (
        <div className="compare-lists">{list('左', result.left)}{list('右', result.right)}</div>
      ) : (
        <p className="empty">左右の作業場を選ぶと変更ファイルを表示します</p>
      )}
      {file && (
        <div className="compare-diff">
          <div className="diff-title">{file.path}（左 ⇄ 右）</div>
          <div className="diff-body"><Editor original={file.left} modified={file.right} path={`cmp:${file.path}`} /></div>
        </div>
      )}
    </div>
  );
}
