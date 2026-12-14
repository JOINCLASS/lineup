import type { AgentDetection } from './types';

// 導入・ログインのコマンド（固定の定義。利用者の入力は連結しない）。
// 確認日: 2026-12-14 — 各 CLI の公式手順（Claude Code・Codex CLI・Gemini CLI のリポジトリ README / docs、
// Aider・Ollama の公式導入ページ）と、手元で動かせる CLI の `--help`（claude --help ほか）で確かめた。
// CLI の版でコマンドが変わりうるので、見直すときはこの日付も更新する。

export interface AgentStep {
  /** 手順の文 */
  text: string;
  /** 実行するコマンド（無ければ文だけの手順） */
  command?: string;
}

interface AgentGuide {
  /** 未導入のとき */
  install: AgentStep[];
  /** ログインが必要なとき */
  login: AgentStep[];
  /** 状態の補足（ログインが必要のとき上に出す文） */
  loginNote?: string;
  docs?: string;
}

const RESCAN: AgentStep = { text: '「再検出」を押す' };

export const AGENT_GUIDES: Record<string, AgentGuide> = {
  claude: {
    install: [{ text: 'Terminal で入れる', command: 'npm install -g @anthropic-ai/claude-code' }, RESCAN],
    login: [{ text: 'Terminal で起動してログインする（起動後に /login）', command: 'claude' }, { text: 'サインインを終えたら、「再検出」を押す' }],
    docs: 'https://docs.claude.com/en/docs/claude-code/overview',
  },
  codex: {
    install: [{ text: 'Terminal で入れる', command: 'npm install -g @openai/codex' }, RESCAN],
    login: [{ text: 'Terminal でログインのコマンドを実行する（ブラウザが開きます）', command: 'codex login' }, { text: 'ブラウザでサインインを終えたら、「再検出」を押す' }],
    loginNote: 'codex login status がログインしていないと返しました。ChatGPT のアカウントか API キーでログインします。',
    docs: 'https://github.com/openai/codex',
  },
  gemini: {
    install: [{ text: 'Terminal で入れる', command: 'npm install -g @google/gemini-cli' }, RESCAN],
    login: [{ text: 'Terminal で起動してログインする（初回にブラウザが開きます）', command: 'gemini' }, { text: 'サインインを終えたら、「再検出」を押す' }],
    docs: 'https://github.com/google-gemini/gemini-cli',
  },
  aider: {
    install: [{ text: 'Terminal で入れる', command: 'pipx install aider-chat' }, RESCAN],
    login: [],
    docs: 'https://aider.chat/docs/install.html',
  },
  ollama: {
    install: [
      { text: 'Terminal で入れる（Homebrew を使う場合）', command: 'brew install ollama' },
      { text: '使うモデルを取ってくる', command: 'ollama pull llama3' },
      RESCAN,
    ],
    login: [],
    docs: 'https://ollama.com/download',
  },
};

/** 状態に応じた手順。使える・不明には出さない */
export function agentSteps(a: Pick<AgentDetection, 'id' | 'status' | 'installCommand'>): AgentStep[] {
  const g = AGENT_GUIDES[a.id];
  if (a.status === 'not-installed') {
    if (g) return g.install;
    return a.installCommand ? [{ text: 'Terminal で入れる', command: a.installCommand }, RESCAN] : [];
  }
  if (a.status === 'login-required') return g?.login ?? [];
  return [];
}

export const agentNote = (a: Pick<AgentDetection, 'id' | 'status'>): string | null =>
  a.status === 'login-required' ? (AGENT_GUIDES[a.id]?.loginNote ?? null) : null;

export const agentDocs = (id: string): string | null => AGENT_GUIDES[id]?.docs ?? null;

/** コマンドをクリップボードへ */
export async function copyCommand(clipboard: { writeText(s: string): Promise<void> }, command: string): Promise<void> {
  await clipboard.writeText(command);
}

export interface RunDeps {
  api: { addTerminal(workspaceId: string): Promise<{ id: string; workspaceId: string; pid: number }> };
  /** 端末の WebSocket を開く（テストで差し替える） */
  openSocket: (workspaceId: string, termId: string) => { send(d: string): void; close(): void; onopen: (() => void) | null };
}

/**
 * 新しい Terminal を開き、コマンドを打ち込んで Enter を送る。
 * 送るのはこのコマンドと Enter（\r）だけ。確認への Yes などは自動で送らない。
 */
export async function runInNewTerminal(deps: RunDeps, workspaceId: string, command: string): Promise<string> {
  const term = await deps.api.addTerminal(workspaceId);
  const socket = deps.openSocket(workspaceId, term.id);
  socket.onopen = () => {
    socket.send(JSON.stringify({ type: 'input', data: `${command}\r` }));
    socket.close();
  };
  return term.id;
}
