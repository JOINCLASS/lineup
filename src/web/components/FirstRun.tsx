import { CircleDashed, Info, RefreshCw, SquareTerminal } from 'lucide-react';
import type { AgentDetection } from '../types';
import { CopyCommand } from './CopyCommand';

/** 初回に見せる Agent（設計どおり 3 つ。この順） */
const FIRST_RUN_IDS = ['claude', 'codex', 'gemini'];
/** 入れたあとにログインする起動コマンド（補足の文には書かず、表の各行に出す） */
const LOGIN_COMMANDS: Record<string, string> = { claude: 'claude', codex: 'codex login', gemini: 'gemini' };
export function firstRunAgents<T extends { id: string }>(agents: T[]): T[] {
  return FIRST_RUN_IDS.map((id) => agents.find((a) => a.id === id)).filter((a): a is T => !!a);
}

/** 使える Agent が0のときの案内（見本 first-run.html）。入力欄の代わりにホームへ出す */
export function searchedText(searched?: string[]): string {
  if (!searched || searched.length === 0) return 'PATH が空です';
  const shown = searched.slice(0, 4).join(' · ');
  return searched.length > 4 ? `${shown} ほか ${searched.length - 4} 件` : shown;
}

export function FirstRun({ agents, searched, busy, onRescan, onRun, onCopy }: {
  agents: AgentDetection[];
  /** 実際に探した PATH の各ディレクトリ */
  searched?: string[];
  busy?: boolean;
  onRescan: () => void;
  /** 「Terminal で実行」。コマンドは検出 API が返す固定の文だけ */
  onRun?: (a: AgentDetection) => void;
  onCopy?: (command: string) => void;
}) {
  return (
    <section className="first-run" aria-labelledby="fr-title">
      <h2 id="fr-title">使える Agent がまだありません</h2>
      <p>Lineup は、この Mac に入っている Agent の CLI に作業させます。下のどれか1つを入れてログインすると、この画面の上に指示を書く欄が出て、すぐに始められます。</p>
      <div className="setup-list" role="list">
        {firstRunAgents(agents).map((a) => (
          <div className="setup-row" role="listitem" key={a.id}>
            <div className="nm">
              <b>{a.label}</b>
              <span className="status s-neutral"><CircleDashed className="icon-sm" aria-hidden="true" /><span className="lbl">{a.statusLabel}</span></span>
              <span className="login-line">ログイン <span className="inline-code nowrap">{LOGIN_COMMANDS[a.id] ?? a.command}</span></span>
            </div>
            <CopyCommand command={a.installCommand ?? a.command} onCopy={onCopy} />
            <div className="acts">
              {onRun && <button type="button" className="btn sm" onClick={() => onRun(a)}><SquareTerminal className="icon-sm" aria-hidden="true" />Terminal で実行</button>}
            </div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 'var(--text-base)', lineHeight: 'var(--leading-base)' }}>
        入れたら、一度その Agent を Terminal で起動してログインします（コマンドは各行の下）。終わったら「再検出」を押してください。
      </p>
      <div className="rowx" style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <button type="button" className="btn primary md" disabled={busy} onClick={onRescan}><RefreshCw className="icon-sm" aria-hidden="true" />再検出</button>
        <a className="btn ghost md" href="/settings/agents">Settings › Agents で詳しく見る</a>
      </div>
      <div className="note-line"><Info className="icon-sm" aria-hidden="true" />探した場所: PATH（{searchedText(searched)}）。Aider・Ollama・自作の Agent は Settings › Agents から。</div>
    </section>
  );
}
