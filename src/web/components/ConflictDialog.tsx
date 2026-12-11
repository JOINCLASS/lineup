import type { ComponentType } from 'react';
import type { Tab } from '../editorState';

type DiffEditor = ComponentType<{ original: string; modified: string; path?: string }>;

export function ConflictDialog({ tab, Editor, onTakeDisk, onOverwrite }: { tab: Tab; Editor: DiffEditor; onTakeDisk: () => void; onOverwrite: () => void }) {
  if (!tab.conflict) return null;
  return (
    <div className="conflict-dialog" role="alertdialog">
      <p className="error">ディスクの内容が変わりました: {tab.path}</p>
      <div className="conflict-diff">
        <Editor original={tab.conflict.content} modified={tab.content} path={tab.path} />
      </div>
      <button type="button" onClick={onTakeDisk}>ディスクを採る</button>
      <button type="button" className="danger" onClick={onOverwrite}>自分の変更で上書き</button>
    </div>
  );
}
