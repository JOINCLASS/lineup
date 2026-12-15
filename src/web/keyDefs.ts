/** 画面全体のキー定義。判定（appKeys）と下の帯の案内（footerHints）は、ここから出す */
export interface KeyDef {
  /** 押すキー（小文字・記号。Enter など） */
  key: string;
  /** ⌘（Windows/Linux は Ctrl）を伴うか */
  mod: boolean;
  /** 案内に出す文言（空なら下の帯に出さない） */
  label: string;
  /** 案内に出すキー表記 */
  keys: string[];
}

export const KEY_DEFS = {
  commandPalette: { key: 'k', mod: true, label: 'コマンド', keys: ['⌘', 'K'] },
  create: { key: 'c', mod: false, label: '指示を書く', keys: ['C'] },
} as const satisfies Record<string, KeyDef>;

/** 下の帯の案内。J/K・↵・/ は一覧が受けるキーなのでここに固定で並べる */
export function footerHints(): { label: string; keys: string[] }[] {
  return [
    { label: '移動', keys: ['J', 'K'] },
    { label: '開く', keys: ['↵'] },
    { label: KEY_DEFS.create.label, keys: [...KEY_DEFS.create.keys] },
    { label: '絞り込み', keys: ['/'] },
    { label: KEY_DEFS.commandPalette.label, keys: [...KEY_DEFS.commandPalette.keys] },
  ];
}
