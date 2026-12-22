import type { createApi } from './api';
import { ConflictError } from './errors';
import { confirmMessage } from './confirmState';

type Api = ReturnType<typeof createApi>;

export interface Tab {
  path: string;
  content: string;
  saved: string;
  /** 読んだ（保存した）ときのディスクの版 */
  version?: string;
  /** 保存時や自動更新で見つかった、ディスク側の現在の内容と版 */
  conflict?: { content: string; version: string };
  /** 開けない理由（バイナリ・大きいファイルなど） */
  unsupported?: string;
  /** 差分タブ（HEAD と作業ツリーの左右比較）。読み取り専用で、保存・自動更新の対象外 */
  diff?: { head: string; working: string };
}

export const DIFF_PREFIX = 'diff:';
export const diffTabTitle = (path: string) => `${path.split('/').pop()}（差分）`;

/** 差分をエディタのタブとして開く（同じファイルの差分タブは内容だけ更新する） */
export const openDiffTab = (tabs: Tab[], d: { path: string; head: string; working: string }): Tab[] => {
  const tab: Tab = { path: DIFF_PREFIX + d.path, content: '', saved: '', diff: { head: d.head, working: d.working } };
  return tabs.some((t) => t.path === tab.path) ? tabs.map((t) => (t.path === tab.path ? tab : t)) : [...tabs, tab];
};

/** 差分の取得。タスク画面と同じ api.diff（base があれば元ブランチとの差）を使う */
export const baseDiffRequest = (api: { diff: (id: string, path: string, base?: string) => Promise<import('./types').DiffResult> }, id: string, path: string, base?: string) =>
  base ? api.diff(id, path, base) : api.diff(id, path);

export const isDirty =(t: Tab) => !t.unsupported && t.content !== t.saved;
export const hasUnsaved = (tabs: Tab[]) => tabs.some(isDirty);

export const UNSAVED_TAB_MESSAGE = '未保存の変更があります。破棄して閉じますか？';

/** 閉じてよいか。未保存なら confirm で確認する */
export const confirmCloseTab = (
  t: Tab,
  confirmFn: (m: string) => boolean | Promise<boolean> = (m) => confirmMessage(m, { title: `${t.path} を保存せずに閉じますか`, confirmLabel: '保存せずに閉じる', danger: true }),
) => !isDirty(t) || confirmFn(`${t.path} の変更は保存されていません。`);

/** 未保存タブを閉じるときの 3 択。primary は「保存して閉じる」、「保存せずに閉じる」は第 3 のボタン、Esc・キャンセルは cancel */
export async function closeTabChoice(t: Tab): Promise<'save' | 'discard' | 'cancel'> {
  const r = await confirmMessage(`${t.path} の変更は保存されていません。`, {
    title: `${t.path} の変更を保存しますか`,
    confirmLabel: '保存して閉じる',
    extraLabel: '保存せずに閉じる',
  });
  return r === true ? 'save' : r === 'extra' ? 'discard' : 'cancel';
}

export const isSaveKey = (e: { key: string; ctrlKey: boolean; metaKey: boolean }) =>
  (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's';

export const openTab = (tabs: Tab[], tab: Tab): Tab[] => (tabs.some((t) => t.path === tab.path) ? tabs : [...tabs, tab]);

const patch = (tabs: Tab[], path: string, f: (t: Tab) => Tab): Tab[] => tabs.map((t) => (t.path === path ? f(t) : t));

export const editTab = (tabs: Tab[], path: string, content: string): Tab[] => patch(tabs, path, (t) => ({ ...t, content }));

export async function loadTab(api: Api, id: string, path: string): Promise<Tab> {
  try {
    const { content, version } = await api.file(id, path);
    return { path, content, saved: content, version };
  } catch (e) {
    return { path, content: '', saved: '', unsupported: (e as Error).message };
  }
}

/** 保存。ディスクの版が違えば（409）タブを衝突状態にして返す。他の失敗は投げる */
export async function saveTab(api: Api, id: string, tabs: Tab[], path: string): Promise<Tab[]> {
  const tab = tabs.find((t) => t.path === path);
  if (!tab || tab.unsupported || tab.diff) return tabs;
  try {
    const r = await api.writeFile(id, path, tab.content, tab.version);
    // 保存中に編集が進んでいても、保存した内容を基準にする
    return patch(tabs, path, (t) => ({ ...t, saved: tab.content, version: r.version ?? t.version, conflict: undefined }));
  } catch (e) {
    if (e instanceof ConflictError) return patch(tabs, path, (t) => ({ ...t, conflict: { content: e.content, version: e.version } }));
    throw e;
  }
}

/** 「ディスクを採る」: ディスクの内容に置き換える */
export const takeDisk = (tabs: Tab[], path: string): Tab[] =>
  patch(tabs, path, (t) =>
    t.conflict ? { path: t.path, content: t.conflict.content, saved: t.conflict.content, version: t.conflict.version } : t,
  );

/** 「自分の変更で上書き」: 衝突で得た最新の版を付けて再送する */
export async function overwriteTab(api: Api, id: string, tabs: Tab[], path: string): Promise<Tab[]> {
  const tab = tabs.find((t) => t.path === path);
  if (!tab?.conflict) return tabs;
  return saveTab(api, id, patch(tabs, path, (t) => ({ ...t, version: t.conflict!.version })), path);
}

/** 他ペインで保存されたタブ（src）を、同じファイルを開いているタブへ反映する。未保存の編集は上書きせず競合にする */
export const syncSaved = (tabs: Tab[], src: Tab): Tab[] =>
  patch(tabs, src.path, (t) => {
    if (t.unsupported || !src.version || t.version === src.version) return t;
    if (!isDirty(t)) return { path: t.path, content: src.saved, saved: src.saved, version: src.version };
    if (t.conflict?.version === src.version) return t;
    return { ...t, conflict: { content: src.saved, version: src.version } };
  });

/** files-changed 用。未編集は読み直し、編集中は版が違えば衝突表示にする */
export async function refreshTabs(api: Api, id: string, tabs: Tab[]): Promise<Tab[]> {
  return Promise.all(
    tabs.map(async (t) => {
      if (t.unsupported || t.diff) return t;
      try {
        const cur = await api.file(id, t.path);
        if (!cur.version || cur.version === t.version) return t;
        if (!isDirty(t)) return { path: t.path, content: cur.content, saved: cur.content, version: cur.version };
        if (t.conflict?.version === cur.version) return t;
        return { ...t, conflict: { content: cur.content, version: cur.version } };
      } catch {
        return t; // 消えた・読めない場合はそのまま
      }
    }),
  );
}
