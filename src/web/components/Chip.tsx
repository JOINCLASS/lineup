import type { ReactNode } from 'react';

/** 札。状態は色だけに頼らず、アイコンと文字を中に入れて使う */
export function Chip({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'danger'; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>;
}
