import { useState, type ComponentType } from 'react';
import type { Tab } from '../editorState';

export type ConflictEditor = ComponentType<{
  original: string;
  modified: string;
  path?: string;
  /** true なら modified 側を編集できる */
  editable?: boolean;
  onModifiedChange?: (v: string) => void;
}>;

/** 差分表示の高さ（画面高に対する割合）。十分に読める大きさにする */
export const CONFLICT_DIFF_HEIGHT_VH = 50;

export function ConflictDialog({
  tab,
  Editor,
  onTakeDisk,
  onOverwrite,
  onEdit,
  initialMode = 'review',
}: {
  tab: Tab;
  Editor: ConflictEditor;
  onTakeDisk: () => void;
  onOverwrite: () => void;
  /** 手で直しているときの編集内容 */
  onEdit?: (content: string) => void;
  initialMode?: 'review' | 'manual';
}) {
  const [mode, setMode] = useState(initialMode);
  if (!tab.conflict) return null;
  const manual = mode === 'manual';
  return (
    <div className="conflict-dialog" role="alertdialog">
      <p className="error">ディスクの内容が変わりました: {tab.path}</p>
      <div className="conflict-diff" style={{ height: `${CONFLICT_DIFF_HEIGHT_VH}vh`, minHeight: 240 }}>
        <Editor original={tab.conflict.content} modified={tab.content} path={tab.path} editable={manual} onModifiedChange={onEdit} />
      </div>
      <div className="conflict-actions">
        <button type="button" onClick={onTakeDisk}>ディスクを採る</button>
        <button type="button" className="danger" onClick={onOverwrite}>自分の変更で上書き</button>
        {manual ? (
          <button type="button" className="primary" onClick={onOverwrite}>この内容で保存</button>
        ) : (
          <button type="button" onClick={() => setMode('manual')}>両方を見て手で直す</button>
        )}
      </div>
    </div>
  );
}
