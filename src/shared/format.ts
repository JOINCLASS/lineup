/** 表示用の整形関数（web・server 共通）。経過時間・単位・モデル名短縮はここに集約する */

/** 経過時間: 59秒まで「30秒」、1時間未満「18分」、1日未満「8時間」、それ以上「1日 2時間」 */
export function elapsedText(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec === 0) return 'なし';
  if (sec < 60) return `${sec}秒`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}分`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}時間`;
  return `${Math.floor(hours / 24)}日 ${hours % 24}時間`;
}

/** Agent 種別 ID → 表示名（画面ではこの対応表のみを使う）。未知の ID はそのまま返す */
export const AGENT_DISPLAY_NAMES: Record<string, string> = { claude: 'Claude Code', codex: 'Codex CLI', gemini: 'Gemini CLI' };
export const agentDisplayName = (id: string): string => AGENT_DISPLAY_NAMES[id] ?? id;

/** 数と単位（複数形の s や半角空白を使わない） */
export const unitText = (n: number, unit: string): string => `${n}${unit}`;

/** モデル名の短縮: claude-opus-4-1-20250805 → opus 4.1。空は「CLI の既定」 */
export function shortModel(model: string): string {
  if (!model) return 'CLI の既定';
  const m = /^claude-(opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(model);
  if (m) return m[3] ? `${m[1]} ${m[2]}.${m[3]}` : `${m[1]} ${m[2]}`;
  return model.replace(/-\d{8}$/, '');
}
