import { createElement } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface IconButtonProps {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

// アイコンだけのボタン。label を title と aria-label の両方に設定する（装飾アイコンは aria-hidden）。
export function IconButton({ label, icon, onClick, disabled, className }: IconButtonProps) {
  return createElement(
    'button',
    { type: 'button', className: className ? `ghost icon-btn ${className}` : 'ghost icon-btn', title: label, 'aria-label': label, onClick, disabled },
    createElement(icon, { 'aria-hidden': 'true' }),
  );
}
