/** キーの単一定義。判定（appKeys）・Settings › キー・下の帯・? の一覧は、すべてここから出す */

/** キー表を持つ画面。home はホーム・タスク・Settings など、workspace は Workspace 画面 */
export type ScreenId = 'home' | 'workspace' | 'task' | 'stats' | 'settings' | 'workspaces';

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
  /** どの画面でも効くキー（? の一覧の「どこでも」）。無ければその画面だけで効く（「この画面」） */
  global?: boolean;
  /** ? の一覧に出す画面（画面ごとのキー定義。ここに無い画面には出さない） */
  help?: readonly ScreenId[];
}

const BOTH = ['home', 'workspace'] as const;
const HOME = ['home'] as const;
const WORKSPACE = ['workspace'] as const;
const WORKSPACE_TASK = ['workspace', 'task'] as const;
const ALL = ['home', 'workspace', 'task', 'stats', 'settings', 'workspaces'] as const;

export const KEY_DEFS = {
  move: { label: '移動', keys: ['J', 'K'], footer: true, help: BOTH },
  open: { label: '開く', keys: ['↵'], footer: true, help: HOME },
  create: { key: 'c', label: '指示を書く', keys: ['C'], footer: true, help: ALL, global: true },
  filter: { label: '絞り込み', keys: ['/'], footer: true, help: HOME },
  commandPalette: { key: 'k', mod: true, label: 'コマンド', keys: ['⌘K'], footer: true, help: ALL, global: true },
  settings: { key: ',', mod: true, label: 'Settings', keys: ['⌘,'], help: ALL, global: true },
  sidebar: { key: '[', label: '左の欄を開閉（幅 1200 未満）', keys: ['['] },
  save: { key: 's', mod: true, label: '保存', keys: ['⌘S'], help: WORKSPACE },
  quickOpen: { key: 'p', mod: true, label: 'ファイル名で開く', keys: ['⌘P'], help: WORKSPACE },
  search: { key: 'f', mod: true, label: '全体検索', keys: ['⌘⇧F'], help: WORKSPACE },
  mdToggle: { key: 'v', mod: true, label: 'Markdown のソース／プレビュー切替', keys: ['⌘⇧V'], help: WORKSPACE },
  terminal: { key: 'j', mod: true, label: 'Terminal にフォーカス', keys: ['⌘J'], help: WORKSPACE_TASK },
  submit: { label: '送信・開始', keys: ['⌘↵'], help: ALL },
  rename: { label: 'ファイル名を変える', keys: ['F2'], help: WORKSPACE },
  split: { key: '\\', mod: true, label: 'Editor を分割／解除', keys: ['⌘\\'], help: WORKSPACE },
  goTasks: { label: 'Tasks へ', keys: ['G', 'T'], help: ALL, global: true },
  goStats: { label: 'Stats へ', keys: ['G', 'S'], help: ALL, global: true },
  goWorkspaces: { label: 'Workspaces へ', keys: ['G', 'W'], help: ALL, global: true },
  help: { key: '?', label: 'ショートカット一覧', keys: ['?'], help: ALL, global: true },
  close: { label: '閉じる', keys: ['Esc'], help: ALL, global: true },
} as const satisfies Record<string, KeyDef>;

interface Row { label: string; keys: string[] }
const defs = (): KeyDef[] => Object.values(KEY_DEFS);
const row = (d: KeyDef): Row => ({ label: d.label, keys: [...d.keys] });

/** 下の帯の案内 */
export function footerHints(): Row[] { return defs().filter((d) => d.footer).map(row); }
/** ? の一覧（画面ごと。省略時は Workspace） */
export function helpRows(screen: ScreenId = 'workspace'): Row[] { return defs().filter((d) => d.help?.includes(screen)).map(row); }
/** ? の一覧を「この画面」と「どこでも」の 2 段に分ける */
export function helpGroups(screen: ScreenId = 'workspace'): { here: Row[]; everywhere: Row[] } {
  const on = defs().filter((d) => d.help?.includes(screen));
  return { here: on.filter((d) => !d.global).map(row), everywhere: on.filter((d) => d.global).map(row) };
}
/** Settings › キー（全件） */
export function settingsKeyRows(): Row[] { return defs().map(row); }
