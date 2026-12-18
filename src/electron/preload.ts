// レンダラへ渡す Electron 専用 API。外観設定を main に通知するだけ。
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('lineupElectron', {
  setTheme: (theme: 'system' | 'light' | 'dark') => ipcRenderer.send('theme:set', theme),
});
