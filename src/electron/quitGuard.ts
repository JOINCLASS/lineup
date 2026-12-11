// ウィンドウ・アプリを閉じる前の未保存確認。画面側は window.__wbHasUnsaved() で状態を公開する。
export const UNSAVED_MESSAGE = '未保存の変更があります。破棄して閉じますか？';

interface WinLike {
  webContents: { executeJavaScript(code: string): Promise<unknown> };
}

/** 閉じてよければ true。未保存があれば ask で確認し、状態が取れないときは閉じる */
export async function confirmWindowClose(win: WinLike, ask: (message: string) => Promise<boolean>): Promise<boolean> {
  let unsaved = false;
  try {
    unsaved = (await win.webContents.executeJavaScript('Boolean(window.__wbHasUnsaved && window.__wbHasUnsaved())')) === true;
  } catch {
    return true;
  }
  return unsaved ? ask(UNSAVED_MESSAGE) : true;
}
