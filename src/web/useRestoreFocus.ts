import { useEffect } from 'react';

/** 開いた時点でフォーカスのあった要素を覚え、閉じる（アンマウント）ときにそこへ戻す。Modal を使わない浮く入力・⌘K 用 */
export function useRestoreFocus(): void {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && before !== document.body && before.isConnected) before.focus?.();
    };
  }, []);
}
