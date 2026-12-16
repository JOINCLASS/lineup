import { Kbd } from './Kbd';

const MODIFIERS = /[⌘⇧⌥⌃]/;

/** キーの箱。修飾キーを含む組み合わせ（⌘ ↵）は1つの枠にまとめ、別々のキー（J K）は別の箱にする */
export function KeyCaps({ keys }: { keys: string[] }) {
  if (keys.length <= 1) return <Kbd>{keys[0]}</Kbd>;
  const combo = keys.some((k) => MODIFIERS.test(k));
  return <span className={combo ? 'kbds' : 'kbds sep'}>{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>;
}
