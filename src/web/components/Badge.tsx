import type { ReactNode } from 'react';

/** 札（見本の `.badge`）。種類・推奨・実績不足など */
export function Badge({ tone, children }: { tone?: 'accent' | 'warn'; children: ReactNode }) {
  return <span className={tone ? `badge ${tone}` : 'badge'}>{children}</span>;
}
