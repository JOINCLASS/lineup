import '../monacoSetup';
import { DiffEditor, Editor } from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import { disposeDiffEditor, type DiffEditorLike } from '../monacoWorkers';

interface CodeProps {
  path: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
}

export function CodeEditor({ path, value, onChange, onSave }: CodeProps) {
  // onMount の登録は一度きりなので、常に最新の onSave を ref 経由で呼ぶ
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  return (
    <Editor
      height="100%"
      theme="vs-dark"
      path={path}
      value={value}
      onChange={(v) => onChange(v ?? '')}
      onMount={(ed, monaco) => ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current())}
    />
  );
}

export function MonacoDiff({ original, modified, path }: { original: string; modified: string; path?: string }) {
  const edRef = useRef<DiffEditorLike | null>(null);
  // ラッパーの自動破棄はモデルを先に dispose して例外になるため、自前の順序で破棄する
  useEffect(
    () => () => {
      if (edRef.current) disposeDiffEditor(edRef.current);
      edRef.current = null;
    },
    [],
  );
  return (
    <DiffEditor
      keepCurrentOriginalModel
      keepCurrentModifiedModel
      onMount={(ed) => {
        edRef.current = ed as unknown as DiffEditorLike;
      }}
      height="100%"
      theme="vs-dark"
      original={original}
      modified={modified}
      originalModelPath={path && `head:${path}`}
      modifiedModelPath={path && `work:${path}`}
      options={{ readOnly: true }}
    />
  );
}
