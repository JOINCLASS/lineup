import { Suspense, type ComponentType } from 'react';
import { DIFF_PREFIX, type Tab } from '../editorState';
import { ConflictDialog, type ConflictEditor } from './ConflictDialog';
import { EditorTabs } from './EditorTabs';
import { KeyCaps } from './KeyCaps';
import { KEY_DEFS } from '../keyDefs';
import { isMarkdownPath } from '../markdown';

/** 空のエディタに出すキーの案内（キーの単一定義から） */
const EMPTY_KEYS = [KEY_DEFS.quickOpen, KEY_DEFS.search, KEY_DEFS.terminal, KEY_DEFS.help];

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

/** Markdown のソース／プレビュー切替を持つエディタ（Markdown のファイルだけで使う） */
export type MarkdownEditorComponent = ComponentType<{
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  modelKey?: string;
  line?: { path: string; n: number; seq: number };
  Editor: CodeEditorComponent;
  focused: boolean;
  onOpenFile?: (path: string) => void;
  readFile?: (path: string) => Promise<string>;
}>;

interface Props {
  Markdown?: MarkdownEditorComponent;
  onOpenFile?: (path: string) => void;
  readFile?: (path: string) => Promise<string>;
  split: boolean;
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
                    {p.Markdown && isMarkdownPath(cur.path) ? (
                      <p.Markdown
                        path={cur.path}
                        modelKey={p.split ? `${s}:${cur.path}` : undefined}
                        value={cur.content}
                        Editor={p.Editor}
                        focused={p.focus === s}
                        onChange={(v) => p.onChange(s, cur.path, v)}
                        onSave={() => p.onSave(s)}
                        line={p.focus === s ? p.line : undefined}
                        onOpenFile={p.onOpenFile}
                        readFile={p.readFile}
                      />
                    ) : (
                      <p.Editor
                        path={cur.path}
                        modelKey={p.split ? `${s}:${cur.path}` : undefined}
                        value={cur.content}
                        onChange={(v) => p.onChange(s, cur.path, v)}
                        onSave={() => p.onSave(s)}
                        line={p.focus === s ? p.line : undefined}
                      />
                    )}
                  </Suspense>
                ) : (
                  !cur && (
                    <div className="editor-empty">
                      <p className="t">ファイルを開いていません</p>
                      <dl className="keys">
                        {EMPTY_KEYS.map((k) => (
                          <div key={k.label} className="key-row">
                            <dt>{k.label}</dt>
                            <dd><KeyCaps keys={[...k.keys]} /></dd>
                          </div>
                        ))}
                      </dl>
                      <p className="help">Agent の起動は下の帯、最近の変更は右の欄から</p>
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
