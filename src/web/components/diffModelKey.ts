/** Monaco の差分エディタのモデルを入れ替える鍵。パスと中身から作り、別ファイル・別内容でモデルを使い回さない（前のファイルの行が混ざるのを防ぐ）。
 *  編集できる差分は打鍵のたびに作り直さないよう、modified を鍵に含めない（includeModified=false） */
export function diffModelKey(path: string | undefined, original: string, modified: string, includeModified = true): string {
  let h = 5381;
  const parts = includeModified ? [original, '\u0000', modified] : [original];
  for (const s of parts) for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${path ?? ''}#${original.length}:${includeModified ? modified.length : 0}:${h.toString(36)}`;
}
