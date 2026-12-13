export type PaneKey = 'tree' | 'changes' | 'terminal';
export type Panes = Record<PaneKey, number>;

export const PANE_MIN: Panes = { tree: 140, changes: 160, terminal: 80 };
export const DEFAULT_PANES: Panes = { tree: 240, changes: 260, terminal: 260 };
const STORAGE_KEY = 'wb.panes';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const defaultStore = (): Store | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

/** ドラッグ量(px)を反映する。右ペイン(changes)と下ペイン(terminal)は境界が反対側なので符号が逆 */
export function dragPane(p: Panes, key: PaneKey, delta: number): Panes {
  const d = key === 'tree' ? delta : -delta;
  return { ...p, [key]: Math.max(PANE_MIN[key], Math.round(p[key] + d)) };
}

export function loadPanes(store: Store | undefined = defaultStore()): Panes {
  try {
    const raw = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null') as Partial<Record<PaneKey, unknown>> | null;
    const out = { ...DEFAULT_PANES };
    for (const k of Object.keys(out) as PaneKey[]) {
      const v = raw?.[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(PANE_MIN[k], v);
    }
    return out;
  } catch {
    return { ...DEFAULT_PANES };
  }
}

export function savePanes(p: Panes, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    // 保存できなくても動作は続ける
  }
}

export type ShortcutAction = 'save' | 'palette' | 'search' | 'terminal' | 'help' | 'closeHelp';
export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: '⌘S', label: '保存' },
  { keys: '⌘P', label: 'ファイル名で開く' },
  { keys: '⌘⇧F', label: '全体検索' },
  { keys: '⌘`', label: 'Terminal にフォーカス' },
  { keys: '?', label: 'ショートカット一覧' },
  { keys: 'Esc', label: '閉じる' },
];

/** キー入力を操作へ対応づける。typing: 入力欄にフォーカス中（「?」を奪わない） */
export function shortcutAction(e: KeyLike, typing = false, helpOpen = false): ShortcutAction | null {
  if (helpOpen && e.key === 'Escape') return 'closeHelp';
  const k = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) {
    if (k === 's' && !e.shiftKey) return 'save';
    if (k === 'p' && !e.shiftKey) return 'palette';
    if (k === 'f' && e.shiftKey) return 'search';
    if (k === '`') return 'terminal';
    return null;
  }
  if (e.key === '?' && !typing) return 'help';
  return null;
}
