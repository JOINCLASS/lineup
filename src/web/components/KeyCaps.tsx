import { Kbd } from './Kbd';

const MODIFIER = /^[⌘⇧⌥⌃]/u;

/** 1 つの表記（⌘⇧F・Esc・J）を、押すキー 1 つずつに分ける。修飾キーは 1 文字ずつ別の箱 */
export function splitKeys(label: string): string[] {
  const out: string[] = [];
  let rest = [...label];
  while (rest.length > 1 && MODIFIER.test(rest[0])) { out.push(rest[0]); rest = rest.slice(1); }
  if (rest.length) out.push(rest.join(''));
  return out;
}

/** キーの箱。1 キー＝1 つの箱（⌘S は「⌘」「S」の 2 つ、J K も別の箱） */
export function KeyCaps({ keys }: { keys: string[] }) {
  return <span className="keycaps">{keys.flatMap(splitKeys).map((k, i) => <Kbd key={`${i}${k}`}>{k}</Kbd>)}</span>;
}
