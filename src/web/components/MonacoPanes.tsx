import '../monacoSetup';
import { DiffEditor, Editor } from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import { THEME_NAME } from '../themes';
import { DIFF_EDITOR_OPTIONS, NO_OVERVIEW_RULER } from './diffOptions';
import { diffModelKey } from './diffModelKey';
import { disposeDiffEditor, type DiffEditorLike } from '../monacoWorkers';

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
    <Editor
      height="100%"
      theme={THEME_NAME}
      path={modelKey ?? path}
      value={value}
      options={{ automaticLayout: true, ...NO_OVERVIEW_RULER }}
      onChange={(v) => onChange(v ?? '')}
      onMount={(ed, monaco) => {
        edRef.current = ed;
        ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current());
        reveal(false);
      }}
    />
  );
}

/** 読み取り専用のファイル表示（タスク画面の File 切替） */
export function MonacoFile({ path, value }: { path: string; value: string }) {
  return <Editor height="100%" theme={THEME_NAME} path={`view:${path}`} value={value} options={{ ...DIFF_EDITOR_OPTIONS, ...NO_OVERVIEW_RULER }} />;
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
      theme={THEME_NAME}
      original={original}
      modified={modified}
      originalModelPath={`head:${modelKey}`}
      modifiedModelPath={`work:${modelKey}`}
      options={{ readOnly: !editable, originalEditable: false, automaticLayout: true, ...NO_OVERVIEW_RULER, ...extraOptions }}
    />
  );
}
