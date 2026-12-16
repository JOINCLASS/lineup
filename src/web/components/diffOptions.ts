/** タスク画面の差分・ファイル表示の共通設定。読み取り専用で行番号を出す（Monaco を読み込まない） */
export const DIFF_EDITOR_OPTIONS = {
  readOnly: true,
  lineNumbers: 'on',
  automaticLayout: true,
  renderSideBySide: false,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
} as const;

/** overview ruler（右端の縦の帯）を出さない設定。差分エディタ・ファイル表示で共通 */
export const NO_OVERVIEW_RULER = {
  renderOverviewRuler: false,
  overviewRulerLanes: 0,
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
} as const;

export const DIFF_VIEW_OPTIONS = { ...DIFF_EDITOR_OPTIONS, ...NO_OVERVIEW_RULER } as const;
