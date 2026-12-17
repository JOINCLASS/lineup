/** キーの単一定義。判定（appKeys）・Settings › キー・下の帯・? の一覧は、すべてここから出す */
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
  /** ? の一覧（Workspace のショートカット）に出すか */
  help?: boolean;
}

export const KEY_DEFS = {
  move: { label: '移動', keys: ['J', 'K'], footer: true, help: true },
  open: { label: '開く', keys: ['↵'], footer: true },
  create: { key: 'c', label: '指示を書く', keys: ['C'], footer: true },
  filter: { label: '絞り込み', keys: ['/'], footer: true },
  commandPalette: { key: 'k', mod: true, label: 'コマンド', keys: ['⌘K'], footer: true },
  settings: { key: ',', mod: true, label: 'Settings', keys: ['⌘,'] },
  sidebar: { key: '[', label: '左の欄を開閉（幅 1200 未満）', keys: ['['] },
  save: { key: 's', mod: true, label: '保存', keys: ['⌘S'], help: true },
  quickOpen: { key: 'p', mod: true, label: 'ファイル名で開く', keys: ['⌘P'], help: true },
  search: { key: 'f', mod: true, label: '全体検索', keys: ['⌘⇧F'], help: true },
  terminal: { key: 'j', mod: true, label: 'Terminal にフォーカス', keys: ['⌘J'], footer: true, help: true },
  help: { key: '?', label: 'ショートカット一覧', keys: ['?'], help: true },
  close: { label: '閉じる', keys: ['Esc'], help: true },
} as const satisfies Record<string, KeyDef>;

interface Row { label: string; keys: string[] }
const defs = (): KeyDef[] => Object.values(KEY_DEFS);
const row = (d: KeyDef): Row => ({ label: d.label, keys: [...d.keys] });

/** 下の帯の案内 */
export function footerHints(): Row[] { return defs().filter((d) => d.footer).map(row); }
/** ? の一覧 */
export function helpRows(): Row[] { return defs().filter((d) => d.help).map(row); }
/** Settings › キー（全件） */
export function settingsKeyRows(): Row[] { return defs().map(row); }
