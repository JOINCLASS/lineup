// 競合画面のキーボード（r12 D4 / N170）。Editor の中でも ⌘K で Lineup のパレットを開き、競合の波線を消す
import type * as Monaco from 'monaco-editor';

/** Editor の中の ⌘K を画面全体へ知らせるイベント。main.tsx がパレットを開く */
export const OPEN_PALETTE_EVENT = 'wb:open-palette';

/** Monaco は ⌘K を和音の始めとして取るので、同じキーを Lineup のパレットに割り当て直す */
export function registerConflictKeys(
  ed: Pick<Monaco.editor.IStandaloneCodeEditor, 'addCommand'>,
  monaco: Pick<typeof Monaco, 'KeyMod' | 'KeyCode'>,
  target: EventTarget = window,
): void {
  ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => target.dispatchEvent(new Event(OPEN_PALETTE_EVENT)));
}

/** 競合のファイルは印の行（<<<<<<< 等）が構文エラーになるので、診断の波線を消す */
export function silenceConflictMarkers(monaco: Pick<typeof Monaco, 'editor'>, model: Monaco.editor.ITextModel): void {
  for (const owner of ['typescript', 'javascript']) monaco.editor.setModelMarkers(model, owner, []);
}
