import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'icon';

const CLASS: Record<ButtonVariant, string> = {
  primary: 'btn primary',
  secondary: 'btn',
  ghost: 'btn ghost',
  danger: 'btn danger',
  'danger-solid': 'btn danger-solid',
  icon: 'btn ghost icon-only',
};

/** ボタン（見本の `.btn`）。5 種: primary・secondary・ghost・danger・icon。size="sm" は 24px */
export function Button({ variant = 'secondary', size, className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' }) {
  const cls = [CLASS[variant], size, className].filter(Boolean).join(' ');
  return <button type={type} className={cls} {...rest} />;
}
