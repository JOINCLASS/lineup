import type { ComponentType } from 'react';
import type { DiffResult } from '../types';

type DiffEditorLike = ComponentType<{ original: string; modified: string; path?: string }>;

export function DiffPanel({ diff, Editor }: { diff: DiffResult | null; Editor: DiffEditorLike }) {
  if (!diff) return <div className="diff-panel empty">変更ファイルを選ぶと差分（HEAD と作業ツリー）を表示します</div>;
  return (
    <div className="diff-panel">
      <div className="diff-title">{diff.path}</div>
      <div className="diff-body">
        <Editor original={diff.head} modified={diff.working} path={diff.path} />
      </div>
    </div>
  );
}
