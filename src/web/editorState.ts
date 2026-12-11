import type { createApi } from './api';

type Api = ReturnType<typeof createApi>;

export interface Tab {
  path: string;
  content: string;
  saved: string;
  /** 開けない理由（バイナリ・大きいファイルなど） */
  unsupported?: string;
}

export const isDirty = (t: Tab) => !t.unsupported && t.content !== t.saved;

export const isSaveKey = (e: { key: string; ctrlKey: boolean; metaKey: boolean }) =>
  (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's';

export const openTab = (tabs: Tab[], tab: Tab): Tab[] => (tabs.some((t) => t.path === tab.path) ? tabs : [...tabs, tab]);

export const editTab = (tabs: Tab[], path: string, content: string): Tab[] =>
  tabs.map((t) => (t.path === path ? { ...t, content } : t));

export async function loadTab(api: Api, id: string, path: string): Promise<Tab> {
  try {
    const { content } = await api.file(id, path);
    return { path, content, saved: content };
  } catch (e) {
    return { path, content: '', saved: '', unsupported: (e as Error).message };
  }
}

export async function saveTab(api: Api, id: string, tabs: Tab[], path: string): Promise<Tab[]> {
  const tab = tabs.find((t) => t.path === path);
  if (!tab || tab.unsupported) return tabs;
  await api.writeFile(id, path, tab.content);
  // 保存中に編集が進んでいても、保存した内容を基準にする
  return tabs.map((t) => (t.path === path ? { ...t, saved: tab.content } : t));
}
