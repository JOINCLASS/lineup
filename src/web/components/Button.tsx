import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';

/** ボタン 5 種（primary・secondary・ghost・danger・icon） */
export function Button({ variant = 'secondary', className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={`btn ${variant}${className ? ` ${className}` : ''}`} {...rest} />;
}
