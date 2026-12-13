// エージェント種別の既定値表（一箇所に集約）と、promptMode / パターンの検証。
// promptMode: arg=起動引数で指示を渡す / ready=readyPattern 出力後に書き込む / immediate=起動直後に書き込む
export const PROMPT_MODES = ['arg', 'ready', 'immediate'] as const;
export type PromptMode = (typeof PROMPT_MODES)[number];

export interface KindDefaults {
  id: string;
  label: string;
  command: string;
  args: string[];
  promptMode: PromptMode;
  /** 準備完了（指示を受け付けられる）を示す出力の正規表現 */
  readyPattern?: string;
  /** 入力待ちを示す出力の正規表現（出力末尾 500 文字・ANSI 除去後に対して判定） */
  idlePattern?: string;
  /** 処理中を示す出力の正規表現。出力の末尾から消えたら入力待ちの候補になる */
  busyPattern?: string;
  /** 人の判断が要る確認画面の正規表現と理由文（busyPattern より優先） */
  attentionPatterns?: AttentionPattern[];
  /** 出力が無い状態がこの秒数続いたら入力待ちとする（既定 2） */
  quietSeconds?: number;
}

export interface AttentionPattern {
  pattern: string;
  /** 固定の日本語文言（PTY 出力は流し込まない） */
  reason: string;
}

export const DEFAULT_QUIET_SECONDS = 2;

// モデル指定の引数の形（FR-2）。確認日: 2026-12-13
// この無人セッションでは各 CLI を実行して --help を確認できなかったため、全種別とも版は「未確認」。
// 下記は各公式ドキュメントの記載に基づく。
// - claude: `--model <model>`（Claude Code CLI reference: 別名 sonnet/opus か完全なモデル名）。版: 未確認
// - aider: `--model <model>`（aider.chat/docs/config/options.html の --model MODEL）。版: 未確認
// - gemini: `-m, --model <model>`（Gemini CLI の commands/configuration ドキュメント）。版: 未確認
// - codex: `-m, --model <model>`（Codex CLI の README / config ドキュメント）。版: 未確認
// - ollama: `ollama run MODEL [PROMPT]`（`ollama run --help` の usage）。モデル必須。版: 未確認

/** モデル名に許す文字: 英数字で始まり、英数字と . _ : / @ + - のみ（シェル特殊文字・空白・先頭 - を拒否） */
const MODEL_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;

export function isValidModelName(m: unknown): m is string {
  return typeof m === 'string' && MODEL_NAME_RE.test(m) && !m.includes('..');
}

/**
 * モデル指定を起動引数にする。引数配列で渡し、シェルは通さない。
 * ollama はモデル必須（未指定は拒否）。buildLaunch は model 未指定なら従来の kind.args を使い、この関数を通らない。
 */
export function modelArgs(kind: Pick<KindDefaults, 'id' | 'args'>, model?: string): string[] {
  if (model === undefined) {
    if (kind.id === 'ollama') throw new Error('ollama はモデルの指定が必要です');
    return [...kind.args];
  }
  if (!isValidModelName(model)) throw new Error(`モデル名が不正です: ${JSON.stringify(model)}（英数字と . _ : / @ + - のみ）`);
  switch (kind.id) {
    case 'claude':
    case 'aider':
      return [...kind.args, '--model', model];
    case 'gemini':
    case 'codex':
      return [...kind.args, '-m', model];
    case 'ollama':
      return ['run', model];
    default:
      // 設定で足した独自 Agent は built-in と同じ経路で --model <名> を渡す
      return [...kind.args, '--model', model];
  }
}

// claude・gemini のパターンは tests/fixtures/ の出力（README 参照: 公式例から作成）で検証済み。
// 処理中の画面には入力欄の案内（"? for shortcuts" / "Type your message"）の代わりに
// "esc to interrupt" / "esc to cancel" が出るため、案内文の有無で入力待ちを判定する。
export const AGENT_KIND_DEFAULTS: KindDefaults[] = [
  {
    id: 'claude', label: 'Claude Code', command: 'claude', args: [], promptMode: 'arg', readyPattern: '\\? for shortcuts', idlePattern: '(\\? for shortcuts|\\(y/n\\))',
    // 実機の出力は ANSI 除去後に語間の空白が消えるため \s* でつなぐ
    busyPattern: 'esc\\s*to\\s*interrupt',
    attentionPatterns: [
      { pattern: "Quick\\s*safety\\s*check|Yes,\\s*I\\s*trust\\s*this\\s*folder|folder\\s*isn't\\s*trusted", reason: 'このフォルダを claude が信頼していません。端末で Yes を選んでください' },
      { pattern: 'Do\\s*you\\s*want\\s*to\\s*proceed\\?', reason: 'ツール実行の許可待ちです。端末で許可するか選んでください' },
    ],
  },
  {
    id: 'gemini', label: 'Gemini CLI', command: 'gemini', args: [], promptMode: 'arg', readyPattern: 'Type your message', idlePattern: 'Type your message',
    busyPattern: 'esc\\s*to\\s*cancel',
    attentionPatterns: [
      { pattern: 'How\\s*would\\s*you\\s*like\\s*to\\s*authenticate|Failed\\s*to\\s*login', reason: 'gemini の認証が必要です。端末でログイン方法を選んで認証してください' },
      { pattern: 'Do\\s*you\\s*trust\\s*this\\s*folder', reason: 'このフォルダを gemini が信頼していません。端末で信頼する項目を選んでください' },
      { pattern: 'Allow\\s*execution\\s*of', reason: 'ツール実行の許可待ちです。端末で許可するか選んでください' },
    ],
  },
  { id: 'aider', label: 'Aider', command: 'aider', args: [], promptMode: 'ready', readyPattern: '(^|\\n)(aider )?>\\s*$', idlePattern: '(^|\\n)(aider )?>\\s*$' },
  { id: 'codex', label: 'Codex CLI', command: 'codex', args: [], promptMode: 'ready', readyPattern: '(›|>)\\s*$', idlePattern: '(›|>)\\s*$',
    attentionPatterns: [{ pattern: 'Would\\s*you\\s*like\\s*to\\s*run\\s*the\\s*following\\s*command', reason: 'ツール実行の許可待ちです。端末で許可するか選んでください' }] },
  { id: 'ollama', label: 'Ollama', command: 'ollama', args: ['run', 'llama3'], promptMode: 'ready', readyPattern: '>>>\\s*$', idlePattern: '>>>\\s*$' },
];

/** 組み込み種別ならその既定、未知（擬似エージェント・利用者定義）は immediate */
export function defaultPromptMode(id: string): PromptMode {
  return AGENT_KIND_DEFAULTS.find((d) => d.id === id)?.promptMode ?? 'immediate';
}

export function isPromptMode(v: unknown): v is PromptMode {
  return typeof v === 'string' && (PROMPT_MODES as readonly string[]).includes(v);
}

function badRegex(v: string): string | null {
  try {
    new RegExp(v);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** 設定の上書き値を検証する。不正な項目ごとに理由を返す */
export function validateKindSettings(s: { promptMode?: unknown; readyPattern?: unknown; idlePattern?: unknown; busyPattern?: unknown; attentionPattern?: unknown }): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (s.promptMode !== undefined && !isPromptMode(s.promptMode)) errors.push(`promptMode が不正: ${String(s.promptMode)}（${PROMPT_MODES.join(' / ')} のいずれか）`);
  for (const key of ['readyPattern', 'idlePattern', 'busyPattern', 'attentionPattern'] as const) {
    const v = s[key];
    if (v === undefined) continue;
    if (typeof v !== 'string') errors.push(`${key} は文字列で指定する`);
    else {
      const m = badRegex(v);
      if (m) errors.push(`${key} が不正な正規表現: ${m}`);
    }
  }
  return { ok: errors.length === 0, errors };
}
