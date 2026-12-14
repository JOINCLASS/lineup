import { ChevronDown, ChevronRight, CircleCheck, CircleDashed, CircleHelp, Copy, ExternalLink, Info, KeyRound, Plus, RefreshCw, SquareTerminal } from 'lucide-react';
import { agentDocs, agentNote, agentSteps } from '../agentsState';
import type { AgentDetection } from '../types';
import type { ModelOption } from '../taskNewState';

const STATUS = {
  available: { cls: 's-done', Icon: CircleCheck },
  'login-required': { cls: 's-waiting', Icon: KeyRound },
  unknown: { cls: 's-neutral', Icon: CircleHelp },
  'not-installed': { cls: 's-neutral', Icon: CircleDashed },
} as const;

/** --version の出力は警告などが混ざることがある。版らしい最初の語だけを1行で出す */
export function shortVersion(v: string | null): string | null {
  if (!v) return null;
  const m = v.match(/\d+(?:\.\d+)+[\w.+-]*/);
  if (m) return m[0];
  const line = v.split('\n').map((l) => l.trim()).find((l) => l && !/^warning\b/i.test(l));
  return line ? line.slice(0, 16) : null;
}

function modelLine(models: ModelOption[], hidden?: { reason: string }): string {
  if (models.length > 0) return `既定のモデル: ${models.map((m) => m.model).join(' · ')}`;
  return hidden ? `モデル一覧に出していません: ${hidden.reason}` : '';
}

export interface AgentsViewProps {
  agents: AgentDetection[];
  /** 入力欄に出る既定モデル一覧と、外した Agent の理由 */
  models?: ModelOption[];
  hiddenModels?: Array<{ agentKind: string; reason: string }>;
  /** 実績（Agent ごとのタスク件数） */
  counts?: Record<string, number>;
  /** 確かめた時刻の表示（相対・現地時刻） */
  checked?: { rel: string; title: string };
  busy?: boolean;
  onRescan: () => void;
  onCopy: (command: string) => void;
  /** 固定のコマンドだけを渡す */
  onRun: (command: string) => void;
}

/** Settings › Agents（見本 agents.html）。状態・場所・版・実績、導入とログインのコマンド、再検出 */
export function AgentsView({ agents, models, hiddenModels, counts = {}, checked, busy, onRescan, onCopy, onRun }: AgentsViewProps) {
  const attn = agents.filter((a) => a.status === 'login-required').length;
  return (
    <>
      <header className="page-head">
        <nav className="crumb" aria-label="現在地"><a href="/settings/agents">Settings</a><ChevronRight className="icon-sm" aria-hidden="true" /><span className="here">Agents</span></nav>
        <div className="head-actions">
          {checked && <span className="composer-meta">確かめた時刻 <span className="rel-time" title={checked.title}>{checked.rel}</span></span>}
          <button type="button" className="btn" data-rescan="1" disabled={busy} onClick={onRescan}><RefreshCw className="icon-sm" aria-hidden="true" />再検出</button>
        </div>
      </header>
      <div className="page-body">
        <div className="settings">
          <nav className="subnav" aria-label="設定の区分">
            <a className="nav-item" href="/">一般</a>
            <a className="nav-item" href="/settings/agents" aria-current="page">Agents{attn > 0 && <span className="count-pill attn num">{attn}</span>}</a>
            <a className="nav-item" href="/">タスク</a>
            <a className="nav-item" href="/">設定ファイル</a>
            <a className="nav-item" href="/">キー</a>
          </nav>
          <div className="settings-body">
            <div className="settings-intro">
              <p>Lineup は、この Mac に入っている Agent の CLI を起動して作業させます。使える Agent だけが New task の「Agent · モデル」に出ます。入れたりログインしたりしたら「再検出」を押してください。</p>
            </div>
            <div className="agent-list" role="list">
              <div className="agent-head"><span></span><span>Agent</span><span>状態</span><span>版</span><span>見つかった場所</span><span className="r">実績</span></div>
              {agents.map((a) => {
                const { cls, Icon } = STATUS[a.status];
                const steps = agentSteps(a);
                const note = agentNote(a);
                const docs = agentDocs(a.id);
                const open = steps.length > 0;
                const Chev = open ? ChevronDown : ChevronRight;
                const n = counts[a.id] ?? 0;
                return (
                  <div className="agent-item" role="listitem" id={a.id} key={a.id}>
                    <div className="agent-row">
                      <Chev className="icon-sm chev" aria-hidden="true" />
                      <span className="nm"><b>{a.label}</b><span className="mono">{a.command}</span></span>
                      {a.status === 'unknown' ? (
                        <span className="st"><span className={`status ${cls}`}><Icon className="icon-sm" aria-hidden="true" /><span className="lbl">{a.statusLabel}</span></span><span className="st-sub">版を確かめられない</span></span>
                      ) : (
                        <span className={`status ${cls}`}><Icon className="icon-sm" aria-hidden="true" /><span className="lbl">{a.statusLabel}</span></span>
                      )}
                      {shortVersion(a.version) ? <span className="mono num" title={a.version ?? undefined} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortVersion(a.version)}</span> : <span className="muted">{a.path ? '不明' : '—'}</span>}
                      {a.path ? <span className="loc" title={a.path}><bdi>{a.path}</bdi></span> : <span className="muted">PATH に {a.command} が見つかりません</span>}
                      <span className={`r num${n ? '' : ' muted'}`}>{n} 件</span>
                    </div>
                    {models && (
                      <div className="agent-models composer-meta" data-models={a.id}>
                        {modelLine(models.filter((m) => m.agentKind === a.id), hiddenModels?.find((h) => h.agentKind === a.id))}
                      </div>
                    )}
                    {open && (
                      <div className="agent-detail">
                        {note && <p>{note}</p>}
                        <ol className="steps">
                          {steps.map((s, i) => (
                            <li key={i}>
                              <div>
                                {s.text}
                                {s.command && (
                                  <div className="cmd">
                                    <span className="prompt-mark">$</span><span className="txt">{s.command}</span>
                                    <button type="button" className="btn ghost sm" onClick={() => onCopy(s.command!)}><Copy className="icon-sm" aria-hidden="true" />コピー</button>
                                    <button type="button" className="btn sm" data-run="1" onClick={() => onRun(s.command!)}><SquareTerminal className="icon-sm" aria-hidden="true" />Terminal で実行</button>
                                  </div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                        {docs && <a className="link" href={docs} target="_blank" rel="noreferrer"><ExternalLink className="icon-sm" aria-hidden="true" />公式の導入手順</a>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="note-line"><Info className="icon-sm" aria-hidden="true" />見つけ方: PATH から各コマンドを探し、<span className="mono">--version</span>（3 秒まで）で版を、ログインを確かめるコマンドがある Agent はその結果で状態を決めます。</div>
            <div><button type="button" className="btn ghost"><Plus className="icon-sm" aria-hidden="true" />自作の Agent を workbench.config.json に足す</button></div>
          </div>
        </div>
      </div>
    </>
  );
}
