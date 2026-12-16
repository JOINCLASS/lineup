import { Kbd } from './Kbd';

/** キーの箱。2つ以上なら1つの枠にまとめ、各キーを別の箱にする（J K など） */
export function KeyCaps({ keys }: { keys: string[] }) {
  return keys.length > 1 ? <span className="kbds">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span> : <Kbd>{keys[0]}</Kbd>;
}
