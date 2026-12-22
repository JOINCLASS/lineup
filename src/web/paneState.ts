import { helpRows } from './keyDefs';

export type PaneKey = 'tree' | 'changes' | 'terminal';
export type Panes = Record<PaneKey, number>;

export const PANE_MIN: Panes = { tree: 140, changes: 160, terminal: 80 };
export const DEFAULT_PANES: Panes = { tree: 240, changes: 300, terminal: 260 };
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

export type ShortcutAction = 'save' | 'palette' | 'search' | 'terminal' | 'help' | 'closeHelp' | 'rename' | 'split';
export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

export const SHORTCUTS: { keys: string; label: string }[] = helpRows().filter((r) => r.keys.length === 1).map((r) => ({ keys: r.keys.join(''), label: r.label }));

/** キー入力を操作へ対応づける。typing: 入力欄にフォーカス中（「?」を奪わない） */
export function shortcutAction(e: KeyLike, typing = false, helpOpen = false): ShortcutAction | null {
  if (helpOpen && e.key === 'Escape') return 'closeHelp';
  const k = e.key.toLowerCase();
  if (e.key === 'F2' && !typing) return 'rename';
  if (e.metaKey || e.ctrlKey) {
    if (e.key === '\\') return 'split';
    if (k === 's' && !e.shiftKey) return 'save';
    if (k === 'p' && !e.shiftKey) return 'palette';
    if (k === 'f' && e.shiftKey) return 'search';
    if (k === '`' || k === 'j') return 'terminal'; // ⌘J が表記。⌘` も従来どおり効く
    return null;
  }
  if (e.key === '?' && !typing) return 'help';
  return null;
}
