import '../monacoSetup';
import { DiffEditor, Editor, type EditorProps } from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import { monacoThemeFor } from '../themes';
import { useResolvedTheme } from '../theme';
import { diffHighlightFor,DIFF_VIEW_OPTIONS, NO_OVERVIEW_RULER } from './diffOptions';
import { languageFromPath } from './languageFromPath';
import { diffModelKey } from './diffModelKey';
import { disposeDiffEditor, type DiffEditorLike } from '../monacoWorkers';
import { registerConflictKeys, silenceConflictMarkers } from '../conflictKeys';
import { findConflictBlocks, resolveConflict, type ConflictChoice } from '../conflictBlocks';

interface CodeProps {
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  /** Monaco のモデル識別子。分割時にペインごとに別モデルにする */
  modelKey?: string;
  line?: { path: string; n: number; seq: number };
}

interface RevealTarget {
  revealLineInCenter: (n: number) => void;
  setPosition: (p: { lineNumber: number; column: number }) => void;
  focus: () => void;
}

/** ファイル表示の共通部品。タスク画面の File 切替（読み取り専用）と Workspace の編集で同じ部品・同じ Monaco 設定を使う */
export function MonacoFileView({ readOnly = true, ...rest }: Omit<EditorProps, 'height' | 'theme' | 'options'> & { readOnly?: boolean }) {
  const theme = monacoThemeFor(useResolvedTheme());
  return <Editor height="100%" theme={theme} language={languageFromPath(rest.path)} options={{ ...DIFF_VIEW_OPTIONS, automaticLayout: true, readOnly }} {...rest} />;
}

export function CodeEditor({ path, value, onChange, onSave, line, modelKey }: CodeProps) {
  const edRef = useRef<RevealTarget | null>(null);
  // 検索ヒットの要求は、対象ファイルが表示中で、まだ適用していないときだけ一度だけ適用する
  const appliedSeq = useRef(0);
  const lineRef = useRef(line);
  lineRef.current = line;
  const reveal = (focus: boolean) => {
    const ed = edRef.current;
    const l = lineRef.current;
    if (!l || !ed || l.path !== path || l.seq === appliedSeq.current) return;
    appliedSeq.current = l.seq;
    ed.revealLineInCenter(l.n);
    ed.setPosition({ lineNumber: l.n, column: 1 });
    if (focus) ed.focus();
  };
  useEffect(() => reveal(true), [line, path]);
  // onMount の登録は一度きりなので、常に最新の onSave を ref 経由で呼ぶ
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  return (
    <MonacoFileView
      path={modelKey ?? path}
      value={value}
      readOnly={false}
      onChange={(v) => onChange(v ?? '')}
      onMount={(ed, monaco) => {
        edRef.current = ed;
        ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current());
        reveal(false);
        attachConflictBlocks(ed);
        registerConflictKeys(ed, monaco);
        // 競合の印の行は構文エラーになる。診断が付いたらその都度消す
        // 内容が競合の印に変わる前に診断が付くことがあるので、診断の変化と内容の変化の両方で消す
        const silence = () => {
          const model = ed.getModel();
          if (model && findConflictBlocks(model.getLinesContent()).length > 0 && monaco.editor.getModelMarkers({ resource: model.uri }).length > 0) { setTimeout(() => silenceConflictMarkers(monaco, model), 0); }
        };
        const subs = [monaco.editor.onDidChangeMarkers(silence), ed.onDidChangeModelContent(silence), ed.onDidChangeModel(silence)];
        silence();
        ed.onDidDispose(() => subs.forEach((s) => s.dispose()));
      }}
    />
  );
}

/** 競合の塊を持つファイルのとき、main 側・タスク側を地色で塗り分け、塊の上に「main 側を使う」「タスク側を使う」「両方」を出す */
type ConflictEd = import('monaco-editor').editor.IStandaloneCodeEditor;
const CHOICES: Array<[ConflictChoice, string]> = [['main', 'main 側を使う'], ['task', 'タスク側を使う'], ['both', '両方']];

/** 塊の全体（印の行を含む）を、選んだ側の行で置き換える。選んだ側が空なら行ごと消す */
function applyChoice(ed: ConflictEd, pick: (lines: string[]) => import('../conflictBlocks').ConflictBlock | undefined, choice: ConflictChoice): boolean {
  const model = ed.getModel();
  const cur = model?.getLinesContent() ?? [];
  const b = pick(cur);
  if (!model || !b) return false;
  const chosen = resolveConflict(cur, b, choice);
  const range = chosen.length
    ? { startLineNumber: b.start, startColumn: 1, endLineNumber: b.end, endColumn: model.getLineMaxColumn(b.end) }
    : b.end < cur.length
      ? { startLineNumber: b.start, startColumn: 1, endLineNumber: b.end + 1, endColumn: 1 }
      : { startLineNumber: Math.max(1, b.start - 1), startColumn: b.start > 1 ? model.getLineMaxColumn(b.start - 1) : 1, endLineNumber: b.end, endColumn: model.getLineMaxColumn(b.end) };
  ed.executeEdits('conflict-choice', [{ range, text: chosen.join('\n') }]);
  return true;
}

/** ⌘K から呼ぶ入口。カーソルのある塊（無ければ最初の塊）に効く */
export interface ConflictCommands { has: () => boolean; choose: (c: ConflictChoice) => void }
declare global { interface Window { __wbConflict?: ConflictCommands } }

function attachConflictBlocks(ed: ConflictEd): void {
  const commands: ConflictCommands = {
    has: () => findConflictBlocks(ed.getModel()?.getLinesContent() ?? []).length > 0,
    choose: (choice) => {
      const line = ed.getPosition()?.lineNumber ?? 1;
      applyChoice(ed, (cur) => { const bs = findConflictBlocks(cur); return bs.find((x) => line >= x.start && line <= x.end) ?? bs[0]; }, choice);
    },
  };
  window.__wbConflict = commands;
  ed.onDidDispose(() => { if (window.__wbConflict === commands) delete window.__wbConflict; });
  const decorations = ed.createDecorationsCollection([]);
  let zones: string[] = [];
  let widgets: Array<{ getId: () => string; getDomNode: () => HTMLElement; getPosition: () => { position: { lineNumber: number; column: number }; preference: number[] } }> = [];
  let sig = '';
  const refresh = () => {
    const lines = ed.getModel()?.getLinesContent() ?? [];
    const blocks = findConflictBlocks(lines);
    const next = JSON.stringify(blocks);
    decorations.set(
      blocks.flatMap((b) => [
        { range: { startLineNumber: b.start, startColumn: 1, endLineNumber: b.start, endColumn: (lines[b.start - 1]?.length ?? 0) + 1 }, options: { isWholeLine: true, className: 'conflict-mark-task', after: { content: 'タスク側（このブランチ）', inlineClassName: 'conflict-label task' } } },
        { range: { startLineNumber: b.start + 1, startColumn: 1, endLineNumber: b.mid - 1, endColumn: 1 }, options: { isWholeLine: true, className: 'conflict-task' } },
        { range: { startLineNumber: b.mid, startColumn: 1, endLineNumber: b.mid, endColumn: 1 }, options: { isWholeLine: true, className: 'conflict-sep' } },
        { range: { startLineNumber: b.mid + 1, startColumn: 1, endLineNumber: b.end - 1, endColumn: 1 }, options: { isWholeLine: true, className: 'conflict-main' } },
        { range: { startLineNumber: b.end, startColumn: 1, endLineNumber: b.end, endColumn: (lines[b.end - 1]?.length ?? 0) + 1 }, options: { isWholeLine: true, className: 'conflict-mark-main', after: { content: 'main 側', inlineClassName: 'conflict-label main' } } },
      ]),
    );
    if (next === sig) return;
    sig = next;
    // ボタンは Content Widget（view zone の中は本文の層に押さえられてクリックできない）。view zone は塊の上の余白だけ
    widgets.forEach((w) => ed.removeContentWidget(w));
    widgets = blocks.map((_, idx) => {
        const dom = document.createElement('div');
        dom.className = 'conflict-actions';
        for (const [choice, label] of CHOICES) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn sm';
          btn.textContent = label;
          btn.addEventListener('mousedown', (e) => e.stopPropagation());
          btn.addEventListener('click', () => applyChoice(ed, (cur) => findConflictBlocks(cur)[idx], choice));
          dom.appendChild(btn);
        }
        const widget = { getId: () => `conflict-actions-${idx}`, getDomNode: () => dom, getPosition: () => ({ position: { lineNumber: blocks[idx].start, column: 1 }, preference: [1] }) };
        ed.addContentWidget(widget);
        return widget;
    });
    ed.changeViewZones((acc) => {
      zones.forEach((z) => acc.removeZone(z));
      zones = blocks.map((b) => acc.addZone({ afterLineNumber: b.start - 1, heightInPx: 32, domNode: document.createElement('div') }));
    });
  };
  refresh();
  ed.onDidChangeModelContent(refresh);
  ed.onDidChangeModel(() => {
    sig = '';
    refresh();
  });
}

/** 新規ファイルの Diff: 左（変更前）が空なので差分表示にせず、全行を「追加」の色にした読み取り専用表示にする（空の「−」行が出ない） */
export function MonacoAdded({ path, value }: { path: string; value: string }) {
  return (
    <MonacoFileView
      path={`added:${path}`}
      value={value}
      onMount={(ed) => {
        const last = value.endsWith('\n') ? value.split('\n').length - 1 : value.split('\n').length;
        ed.createDecorationsCollection([{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: Math.max(1, last), endColumn: 1 }, options: { isWholeLine: true, className: 'line-added', linesDecorationsClassName: 'line-added-gutter' } }]);
      }}
    />
  );
}

/** 読み取り専用のファイル表示（タスク画面の File 切替） */
export function MonacoFile({ path, value }: { path: string; value: string }) {
  return <MonacoFileView path={`view:${path}`} value={value} />;
}

export function MonacoDiff({
  original,
  modified,
  path,
  editable,
  onModifiedChange,
  extraOptions,
}: {
  /** 呼び出し側だけの表示設定（タスク画面の行内表示など） */
  extraOptions?: Record<string, unknown>;
  original: string;
  modified: string;
  path?: string;
  editable?: boolean;
  onModifiedChange?: (v: string) => void;
}) {
  const theme = monacoThemeFor(useResolvedTheme());
  const edRef = useRef<DiffEditorLike | null>(null);
  const onChangeRef = useRef(onModifiedChange);
  onChangeRef.current = onModifiedChange;
  // ラッパーの自動破棄はモデルを先に dispose して例外になるため、自前の順序で破棄する
  useEffect(
    () => () => {
      if (edRef.current) disposeDiffEditor(edRef.current);
      edRef.current = null;
    },
    [],
  );
  // パスと中身ごとに別のモデル・別のエディタにする（新規ファイルの Diff に前のファイルの行が残らない）
  const modelKey = diffModelKey(path, original, modified, !editable);
  return (
    <DiffEditor
      key={modelKey}
      keepCurrentOriginalModel
      keepCurrentModifiedModel
      onMount={(ed) => {
        edRef.current = ed as unknown as DiffEditorLike;
        const mod = ed.getModifiedEditor();
        mod.onDidChangeModelContent(() => onChangeRef.current?.(mod.getValue()));
      }}
      height="100%"
      theme={theme}
      language={languageFromPath(path)}
      original={original}
      modified={modified}
      originalModelPath={`head:${modelKey}`}
      modifiedModelPath={`work:${modelKey}`}
      options={{ readOnly: !editable, originalEditable: false, automaticLayout: true, ...NO_OVERVIEW_RULER, ...diffHighlightFor(!!editable), ...extraOptions }}
    />
  );
}
