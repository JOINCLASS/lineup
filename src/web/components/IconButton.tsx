import { createElement } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface IconButtonProps {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** 乗ったときの説明（キーの案内つきなど）。無ければ label */
  title?: string;
  /** 切り替えのボタン（押した状態を aria-pressed で示す） */
  pressed?: boolean;
}

// アイコンだけのボタン。label を aria-label に、title（無ければ label）を title に設定する（装飾アイコンは aria-hidden）。
export function IconButton({ label, icon, onClick, disabled, className, title, pressed }: IconButtonProps) {
  return createElement(
    'button',
    { type: 'button', className: className ? `ghost icon-btn ${className}` : 'ghost icon-btn', title: title ?? label, 'aria-label': label, 'aria-pressed': pressed, onClick, disabled },
    createElement(icon, { 'aria-hidden': 'true' }),
  );
}
