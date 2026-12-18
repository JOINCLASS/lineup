/** キーの単一定義。判定（appKeys）・Settings › キー・下の帯・? の一覧は、すべてここから出す */

/** キー表を持つ画面。home はホーム・タスク・Settings など、workspace は Workspace 画面 */
export type ScreenId = 'home' | 'workspace';

export interface KeyDef {
  /** 押すキー（小文字・記号。判定に使うものだけ） */
  key?: string;
  /** ⌘（Windows/Linux は Ctrl）を伴うか */
  mod?: boolean;
  /** 案内に出す文言 */
  label: string;
  /** 案内に出すキー表記（1要素が1つの箱。「J K」は ['J', 'K'] の2つの箱） */
  keys: string[];
  /** 下の帯に出すか */
  footer?: boolean;
  /** ? の一覧に出す画面（画面ごとのキー定義。ここに無い画面には出さない） */
  help?: readonly ScreenId[];
}

const BOTH = ['home', 'workspace'] as const;
const HOME = ['home'] as const;
const WORKSPACE = ['workspace'] as const;

export const KEY_DEFS = {
  move: { label: '移動', keys: ['J', 'K'], footer: true, help: BOTH },
  open: { label: '開く', keys: ['↵'], footer: true, help: HOME },
  create: { key: 'c', label: '指示を書く', keys: ['C'], footer: true, help: HOME },
  filter: { label: '絞り込み', keys: ['/'], footer: true, help: HOME },
  commandPalette: { key: 'k', mod: true, label: 'コマンド', keys: ['⌘K'], footer: true, help: HOME },
  settings: { key: ',', mod: true, label: 'Settings', keys: ['⌘,'] },
  sidebar: { key: '[', label: '左の欄を開閉（幅 1200 未満）', keys: ['['] },
  save: { key: 's', mod: true, label: '保存', keys: ['⌘S'], help: WORKSPACE },
  quickOpen: { key: 'p', mod: true, label: 'ファイル名で開く', keys: ['⌘P'], help: WORKSPACE },
  search: { key: 'f', mod: true, label: '全体検索', keys: ['⌘⇧F'], help: WORKSPACE },
  terminal: { key: 'j', mod: true, label: 'Terminal にフォーカス', keys: ['⌘J'], footer: true, help: WORKSPACE },
  help: { key: '?', label: 'ショートカット一覧', keys: ['?'], help: BOTH },
  close: { label: '閉じる', keys: ['Esc'], help: BOTH },
} as const satisfies Record<string, KeyDef>;

interface Row { label: string; keys: string[] }
const defs = (): KeyDef[] => Object.values(KEY_DEFS);
const row = (d: KeyDef): Row => ({ label: d.label, keys: [...d.keys] });

/** 下の帯の案内 */
export function footerHints(): Row[] { return defs().filter((d) => d.footer).map(row); }
/** ? の一覧（画面ごと。省略時は Workspace） */
export function helpRows(screen: ScreenId = 'workspace'): Row[] { return defs().filter((d) => d.help?.includes(screen)).map(row); }
/** Settings › キー（全件） */
export function settingsKeyRows(): Row[] { return defs().map(row); }
