/** タスク画面の差分・ファイル表示の共通設定。読み取り専用で行番号を出す（Monaco を読み込まない） */
export const DIFF_EDITOR_OPTIONS = {
  readOnly: true,
  lineNumbers: 'on',
  automaticLayout: true,
  renderSideBySide: false,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
} as const;
