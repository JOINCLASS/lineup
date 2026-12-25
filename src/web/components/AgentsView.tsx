import { ChevronRight, CircleCheck, CircleDashed, CircleHelp, Copy, ExternalLink, Info, KeyRound, Plus, RefreshCw, SquareTerminal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { agentDocs, agentNote, agentSteps } from '../agentsState';
import { resolveBilling } from '../../shared/task';
import type { AgentDetection } from '../types';
import type { ModelOption } from '../taskNewState';

const STATUS = {
  available: { cls: 's-done', Icon: CircleCheck },
  'login-required': { cls: 's-waiting', Icon: KeyRound },
  unknown: { cls: 's-neutral', Icon: CircleHelp },
  'not-installed': { cls: 's-neutral', Icon: CircleDashed },
} as const;

/** 状態「不明」の title（ログインできているかを確かめる手がかりが無い） */
const UNKNOWN_TITLE = 'ログインできているかを確かめる手がかり（認証の設定やログイン情報）が見つかりませんでした。使える場合があります';

/** --version の出力は警告などが混ざることがある。版らしい最初の語だけを1行で出す */
export function shortVersion(v: string | null): string | null {
  if (!v) return null;
  const m = v.match(/\d+(?:\.\d+)+[\w.+-]*/);
  if (m) return m[0];
  const line = v.split('\n').map((l) => l.trim()).find((l) => l && !/^warning\b/i.test(l));
  return line ? line.slice(0, 16) : null;
}

/** 版の欄の title。版の文字列が取れているのに番号を読み取れず「不明」と出すときは、その理由を添える */
export function versionTitle(version: string | null, ver: string | null): string | undefined {
  if (!version) return undefined;
  return ver ? version : `版の文字列は取れていますが、番号として読み取れませんでした: ${version.trim().slice(0, 80)}`;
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
  /** Settings の左の区分（SettingsNav） */
  nav?: ReactNode;
  onRescan: () => void;
  onCopy: (command: string) => void;
  /** 固定のコマンドだけを渡す */
  onRun: (command: string) => void;
  /** 画面からモデルを足す。無ければ追加欄を出さない */
  onAddModel?: (agentKind: string, model: string) => Promise<void>;
}

/** Settings › Agents（見本 agents.html）。状態・場所・版・実績、導入とログインのコマンド、再検出 */
/** モデル名を入れて足す（ユーザー設定に保存。リポジトリの設定は変えない） */
function AddModelForm({ agentKind, onAdd }: { agentKind: string; onAdd: (agentKind: string, model: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const submit = () => {
    const m = name.trim();
    if (!m) { setError('モデル名を入力してください'); return; }
    onAdd(agentKind, m).then(() => { setName(''); setError(''); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  return (
    <div className="add-model">
      <input
        className="input"
        aria-label={`${agentKind} のモデル名`}
        placeholder="モデル名を入力"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
      />
      <button type="button" className="btn sm" data-add-model={agentKind} onClick={submit}><Plus className="icon-sm" aria-hidden="true" />モデルを追加</button>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  );
}

/** 1つの Agent の行（details/summary。キーボードでも開閉でき、再検出で描き直しても開閉の状態を保つ）。押すと詳細（見つかった場所・モデルと追加・導入とログインの手順）を開く。手順が要る Agent は最初から開く */
function AgentItem({ a, models, hidden, count, onCopy, onRun, onAddModel }: {
  a: AgentDetection;
  models?: ModelOption[];
  hidden?: { reason: string };
  count: number;
  onCopy: (command: string) => void;
  onRun: (command: string) => void;
  onAddModel?: (agentKind: string, model: string) => Promise<void>;
}) {
  const { cls, Icon } = STATUS[a.status];
  const steps = agentSteps(a);
  const note = agentNote(a);
  const docs = agentDocs(a.id);
  const ver = shortVersion(a.version);
  const detailId = `agent-detail-${a.id}`;
  const statusTitle = a.statusLabel === '不明' ? UNKNOWN_TITLE : undefined;
  const installed = a.status !== 'not-installed';
  const noModels = installed && !!hidden && !models?.length;
  // モデルごとに課金（定額（プラン）／API）を添える。単価が無いものは何も付けない
  // 「API: opus・sonnet ／ 定額: claude-max」の 2 つにまとめる（API をモデルごとに繰り返さない）
  const modelSummary = (list: ModelOption[]) => {
    const names = (b: string) => list.filter((m) => resolveBilling(m) === b).map((m) => (b === 'subscription' && m.plan ? `${m.model}（${m.plan}）` : m.model));
    const api = names('api'), sub = names('subscription'), rest = names('unknown');
    return [api.length ? `API: ${api.join('・')}` : '', sub.length ? `定額: ${sub.join('・')}` : '', rest.join('・')].filter(Boolean).join(' ／ ');
  };
  const summary = models === undefined ? '' : models.length > 0 ? modelSummary(models) : noModels ? 'モデルなし' : '—';
  const first = models?.[0];
  // 最初のモデルだけでなく、その Agent の全モデルの billing を出す（混在なら両方）
  const billing = models?.length ? [...new Set(models.map((m) => resolveBilling(m)))].sort().join(',') : undefined;
  const plan = first?.plan;
  return (
    <details className="agent-item" role="listitem" id={a.id} open={steps.length > 0}>
      <summary className="agent-row" aria-controls={detailId}>
        <ChevronRight className="icon-sm chev" aria-hidden="true" />
        <span className="nm"><b>{a.label}</b><span className="mono">{a.command}{billing && <span data-billing={billing}> · {billing.split(',').map((b) => (b === 'subscription' ? '定額' : b === 'unknown' ? '単価未設定' : 'API')).join('・')}{plan && <span data-plan={plan}> · {plan}</span>}</span>}</span></span>
        {a.status === 'unknown' && !ver ? (
          <span className="st"><span className={`status ${cls}`} title={statusTitle}><Icon className="icon-sm" aria-hidden="true" /><span className="lbl">{a.statusLabel}</span></span><span className="st-sub" title="版を確かめられないため、ログインできているかも確かめられません（使える場合があります）">版を確かめられない</span></span>
        ) : (
          <span className={`status ${cls}`} title={statusTitle}><Icon className="icon-sm" aria-hidden="true" /><span className="lbl">{a.statusLabel}</span></span>
        )}
        <span className={`models-sum${noModels ? ' attn' : ''}`} title={noModels ? hidden!.reason : summary}>{summary}</span>
        <span className="ver mono num" title={versionTitle(a.version, ver)}>{ver ?? (a.path ? '不明' : '—')}</span>
        <span className={`r num${count ? '' : ' muted'}`}>{count} 件</span>
      </summary>
      <div className="agent-detail" id={detailId}>
        <dl className="agent-facts">
          <dt>見つかった場所</dt>
          <dd>{a.path ? <span className="mono loc-full" title={a.path}>{a.path}</span> : <span className="muted">PATH に {a.command} が見つかりません</span>}</dd>
          <dt className="ver-dt">版</dt>
          <dd className="ver-dd mono">{ver ?? (a.path ? '不明' : '—')}</dd>
          {models && (
            <>
              <dt>モデル</dt>
              <dd data-models={a.id}>
                {models.length > 0 && (
                  <span className="model-chips">{models.map((m) => <span key={m.model} className="badge mono">{m.model}</span>)}</span>
                )}
                {models.length === 0 && hidden && installed && <p className="field-note">モデル一覧に出していません: {hidden.reason}</p>}
                {models.length === 0 && !(hidden && installed) && <span className="muted">{installed ? '既定のモデルはありません' : '入れると使えるモデルがここに出ます'}</span>}
                {onAddModel && installed && <AddModelForm agentKind={a.id} onAdd={onAddModel} />}
              </dd>
            </>
          )}
        </dl>
        {(note || steps.length > 0) && (
          <div className="agent-steps">
            {note && <p>{note}</p>}
            {steps.length > 0 && (
              <ol className="steps">
                {steps.map((st, i) => (
                  <li key={i}>
                    <div>
                      {st.text}
                      {st.command && (
                        <div className="cmd">
                          <span className="prompt-mark">$</span><span className="txt">{st.command}</span>
                          <button type="button" className="btn ghost sm" onClick={() => onCopy(st.command!)}><Copy className="icon-sm" aria-hidden="true" />コピー</button>
                          <button type="button" className="btn sm" data-run="1" onClick={() => onRun(st.command!)}><SquareTerminal className="icon-sm" aria-hidden="true" />Terminal で実行</button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
        {docs && steps.length > 0 && <a className="link" href={docs} target="_blank" rel="noreferrer"><ExternalLink className="icon-sm" aria-hidden="true" />公式の導入手順</a>}
      </div>
    </details>
  );
}

export function AgentsView({ agents, models, hiddenModels, counts = {}, checked, busy, nav, onRescan, onCopy, onRun, onAddModel }: AgentsViewProps) {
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
          {nav}
          <div className="settings-body">
            <div className="settings-intro">
              <p>Lineup は、この Mac に入っている Agent の CLI を起動して作業させます。使える Agent だけが New task の「Agent · モデル」に出ます。入れたりログインしたりしたら「再検出」を押してください。</p>
            </div>
            <div className="agent-list" role="list">
              <div className="agent-head" aria-hidden="true"><span></span><span>Agent</span><span>状態</span><span>モデル</span><span className="ver">版</span><span className="r">実績</span></div>
              {[...agents].sort((x, y) => Number(x.status === 'not-installed') - Number(y.status === 'not-installed')).map((a) => (
                <AgentItem
                  key={a.id}
                  a={a}
                  models={models?.filter((m) => m.agentKind === a.id)}
                  hidden={hiddenModels?.find((h) => h.agentKind === a.id)}
                  count={counts[a.id] ?? 0}
                  onCopy={onCopy}
                  onRun={onRun}
                  onAddModel={models ? onAddModel : undefined}
                />
              ))}
            </div>
            <div className="note-line"><Info className="icon-sm" aria-hidden="true" />見つけ方: PATH から各コマンドを探し、<span className="mono">--version</span>（3 秒まで）で版を、ログインを確かめるコマンドがある Agent はその結果で状態を決めます。</div>
            <div><button type="button" className="btn ghost"><Plus className="icon-sm" aria-hidden="true" />自作の Agent を workbench.config.json に足す</button></div>
          </div>
        </div>
      </div>
    </>
  );
}
