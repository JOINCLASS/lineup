/** クリップボードへ書く。書けなければ false（呼び出し側が通知する） */
export async function copyText(text: string, clipboard: { writeText(t: string): Promise<void> } | undefined = typeof navigator === 'undefined' ? undefined : navigator.clipboard): Promise<boolean> {
  if (!clipboard) return false;
  try { await clipboard.writeText(text); return true; } catch { return false; }
}
