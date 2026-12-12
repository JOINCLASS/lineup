// 種別ごとのトークン数・費用パーサ。CLI 出力に該当表記がある種別だけ登録する。
// 現状の組み込み種別（claude / gemini / aider / codex / ollama）は対話 UI の出力に安定した表記を確認できていないため、
// パーサを持たず全て null（「不明」）で出荷する。パーサは registerUsageParser で追加する。
import type { CandidateUsage } from '../shared/runCompletion';

export type UsageParser = (output: string) => CandidateUsage;

const parsers = new Map<string, UsageParser>();

export function registerUsageParser(kindId: string, parser: UsageParser): void {
  parsers.set(kindId, parser);
}

const finite = (n: number | null): number | null => (n !== null && Number.isFinite(n) && n >= 0 ? n : null);

/** パーサの無い種別・取れない項目は null（0 や推測値にしない） */
export function parseUsage(kindId: string, output: string): CandidateUsage {
  const p = parsers.get(kindId);
  if (!p) return { tokens: null, costUsd: null };
  try {
    const u = p(output);
    return { tokens: finite(u.tokens), costUsd: finite(u.costUsd) };
  } catch {
    return { tokens: null, costUsd: null };
  }
}
