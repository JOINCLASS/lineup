// 外観設定（System / Light / Dark）と実効テーマ（light / dark）を一箇所で管理する
import { useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'lineup.theme';

/** 保存値の解釈。未設定・不正値は System */
export function parseTheme(v: unknown): ThemePref {
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
}

export function resolveTheme(pref: ThemePref, systemLight: boolean): ResolvedTheme {
  return pref === 'system' ? (systemLight ? 'light' : 'dark') : pref;
}

const listeners = new Set<() => void>();
let mq: MediaQueryList | null = null;

function systemLight(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;
}

export function getThemePref(): ThemePref {
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return 'system'; }
}

export function getResolvedTheme(): ResolvedTheme {
  return resolveTheme(getThemePref(), systemLight());
}

/** Electron の main へ設定値を通知する。Electron 専用 API（preload の lineupElectron）が無い Web 単体では何もしない */
export function notifyElectronTheme(pref: ThemePref): void {
  try {
    (globalThis as { lineupElectron?: { setTheme?: (t: ThemePref) => void } }).lineupElectron?.setTheme?.(pref);
  } catch { /* 通知に失敗しても画面は切り替える */ }
}

function apply() {
  const t = getResolvedTheme();
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', t);
    document.documentElement.style.colorScheme = t;
  }
  listeners.forEach((l) => l());
}

export function setThemePref(pref: ThemePref): void {
  try { localStorage.setItem(THEME_KEY, pref); } catch { /* 保存できなくても画面は切り替える */ }
  notifyElectronTheme(pref);
  apply();
}

/** 実効テーマの変更を購読する。OS の配色変更にも追従する */
export function subscribeTheme(fn: () => void): () => void {
  if (listeners.size === 0 && typeof matchMedia === 'function') {
    mq = matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener?.('change', apply);
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && mq) { mq.removeEventListener?.('change', apply); mq = null; }
  };
}

/** 起動時に一度呼ぶ。OS の変更を購読し続ける */
export function initTheme(): void {
  notifyElectronTheme(getThemePref());
  apply();
  subscribeTheme(() => {});
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeTheme, getResolvedTheme, () => 'dark');
}

export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribeTheme, getThemePref, () => 'system');
}
