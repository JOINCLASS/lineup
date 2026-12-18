// 外観設定の main 側。nativeTheme と窓の背景色を保存テーマに合わせる（electron を import しないので単体でテストできる）。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type ThemePref = 'system' | 'light' | 'dark';

/** 窓の背景色。dark は --bg-app（#0e0f11）と同じ。light は light の --bg-app 相当 */
export const THEME_BACKGROUND = { dark: '#0e0f11', light: '#ffffff' } as const;

export function parseTheme(v: unknown): ThemePref {
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}

/** 保存テーマと OS の配色（dark か）から、窓の背景色を決める */
export function backgroundFor(pref: ThemePref, systemDark: boolean): string {
  const resolved = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
  return THEME_BACKGROUND[resolved];
}

function readSettings(file: string): Record<string, unknown> {
  try {
    if (!existsSync(file)) return {};
    const v = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function loadTheme(file: string): ThemePref {
  return parseTheme(readSettings(file).theme);
}

export function saveTheme(file: string, pref: ThemePref): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...readSettings(file), theme: pref }, null, 2));
}

export interface ThemeTargets {
  /** shouldUseDarkColors は themeSource を変えた後の値を読む（system に戻したときに OS の配色へ追従させるため） */
  nativeTheme: { themeSource: ThemePref; readonly shouldUseDarkColors: boolean };
  win: { setBackgroundColor(c: string): void; isDestroyed(): boolean } | null;
}

/** theme:set の本体。themeSource と窓の背景色を同じ値から更新し、解釈した設定値を返す */
export function applyTheme(value: unknown, t: ThemeTargets): ThemePref {
  const pref = parseTheme(value);
  t.nativeTheme.themeSource = pref;
  if (t.win && !t.win.isDestroyed()) t.win.setBackgroundColor(backgroundFor(pref, t.nativeTheme.shouldUseDarkColors));
  return pref;
}
