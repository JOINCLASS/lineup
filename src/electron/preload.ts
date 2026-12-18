// レンダラへ渡す Electron 専用 API。外観設定の通知と、左上のリポジトリの切り替え。
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('lineupElectron', {
  setTheme: (theme: 'system' | 'light' | 'dark') => ipcRenderer.send('theme:set', theme),
  /** 最近開いたリポジトリ（新しい順）と今のリポジトリ */
  listRepos: (): Promise<{ current: string | null; recent: string[] }> => ipcRenderer.invoke('repo:list'),
  /** path を開く。省略するとフォルダを選ぶダイアログを出す */
  openRepo: (path?: string) => ipcRenderer.send('repo:open', path),
});
