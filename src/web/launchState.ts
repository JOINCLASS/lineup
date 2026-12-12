import type { AgentKind } from './types';

/** localStorage のうち使う部分（テストで差し替えられる） */
export interface KindStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'workbench.lastAgentKind';

const defaultStore = (): KindStore | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** 導入済みを上に、未導入を下に（それぞれ元の順を保つ） */
export function orderKinds(kinds: AgentKind[]): AgentKind[] {
  return [...kinds.filter((k) => k.installed), ...kinds.filter((k) => !k.installed)];
}

/** 起動の既定の種別: 前回選んだ導入済みの種別、無ければ導入済みの先頭 */
export function lastKind(kinds: AgentKind[], store: KindStore | null = defaultStore()): string {
  let saved: string | null = null;
  try {
    saved = store?.getItem(KEY) ?? null;
  } catch {
    saved = null;
  }
  const ok = kinds.find((k) => k.installed && k.id === saved);
  return ok?.id ?? kinds.find((k) => k.installed)?.id ?? '';
}

export function saveKind(id: string, store: KindStore | null = defaultStore()): void {
  try {
    store?.setItem(KEY, id);
  } catch {
    /* 保存できなくても起動はできる */
  }
}
