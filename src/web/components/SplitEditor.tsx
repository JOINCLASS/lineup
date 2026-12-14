import { Suspense, type ComponentType } from 'react';
import { Columns2 } from 'lucide-react';
import { DIFF_PREFIX, type Tab } from '../editorState';
import { ConflictDialog, type ConflictEditor } from './ConflictDialog';
import { EditorTabs } from './EditorTabs';

export type Side = 'left' | 'right';
export interface PaneData {
  tabs: Tab[];
  active: string | null;
}
export type CodeEditorComponent = ComponentType<{
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  modelKey?: string;
  line?: { path: string; n: number; seq: number };
}>;

interface Props {
  split: boolean;
  onToggleSplit: () => void;
  left: PaneData;
  right: PaneData;
  focus: Side;
  Editor: CodeEditorComponent;
  DiffEditor: ConflictEditor;
  line?: { path: string; n: number; seq: number };
  onFocus: (s: Side) => void;
  onSelect: (s: Side, path: string) => void;
  onClose: (s: Side, path: string) => void;
  onChange: (s: Side, path: string, v: string) => void;
  onSave: (s: Side) => void;
  onTakeDisk: (s: Side) => void;
  onOverwrite: (s: Side) => void;
}

/** エディタ領域。split なら左右 2 ペイン（各ペインが独立のタブを持つ） */
export function SplitEditor(p: Props) {
  const sides: Side[] = p.split ? ['left', 'right'] : ['left'];
  return (
    <div className={p.split ? 'split-editor split' : 'split-editor'}>
      <div className="split-bar">
        <button type="button" className="btn sm" aria-pressed={p.split} title={p.split ? '分割を解除' : 'エディタを左右に分割'} onClick={p.onToggleSplit}>
          <Columns2 aria-hidden="true" />{p.split ? '分割解除' : '分割'}
        </button>
      </div>
      <div className="split-panes">
        {sides.map((s) => {
          const d = s === 'left' ? p.left : p.right;
          const cur = d.tabs.find((t) => t.path === d.active);
          return (
            <div key={s} className={`editor-pane ${s}${p.focus === s && p.split ? ' focused' : ''}`} onMouseDown={() => p.onFocus(s)}>
              <EditorTabs tabs={d.tabs} active={d.active} onSelect={(path) => p.onSelect(s, path)} onClose={(path) => p.onClose(s, path)} />
              {cur?.conflict && (
                <Suspense fallback={null}>
                  <ConflictDialog tab={cur} Editor={p.DiffEditor} onTakeDisk={() => p.onTakeDisk(s)} onOverwrite={() => p.onOverwrite(s)} onEdit={(v) => p.onChange(s, cur.path, v)} />
                </Suspense>
              )}
              <div className="editor-body">
                {cur?.diff ? (
                  <Suspense fallback={<p className="empty">読み込み中…</p>}>
                    <p.DiffEditor original={cur.diff.head} modified={cur.diff.working} path={cur.path.slice(DIFF_PREFIX.length)} />
                  </Suspense>
                ) : cur && !cur.unsupported ? (
                  <Suspense fallback={<p className="empty">読み込み中…</p>}>
                    <p.Editor
                      path={cur.path}
                      modelKey={p.split ? `${s}:${cur.path}` : undefined}
                      value={cur.content}
                      onChange={(v) => p.onChange(s, cur.path, v)}
                      onSave={() => p.onSave(s)}
                      line={p.focus === s ? p.line : undefined}
                    />
                  </Suspense>
                ) : (
                  !cur && (
                    <div className="editor-empty">
                      <p className="empty">左の木からファイルを開いてください</p>
                      <ul>
                        <li>⌘P でファイルを開く</li>
                        <li>下の Terminal から Agent を起動する</li>
                        <li>最近の変更は右の Git の欄で確認する</li>
                      </ul>
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
