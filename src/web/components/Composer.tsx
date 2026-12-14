import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { placeBubble } from '../bubbleState';
import { ArrowRight, ArrowUp, Bot, Check, ChevronDown, GitBranch, ListChecks, Tag } from 'lucide-react';
import { composeKey, type AgentChoice, type Draft, type UnusableAgent } from '../composeState';
import { pct } from '../statsViewState';
import { Kbd } from './Kbd';

export type ComposeMenu = 'kind' | 'agent' | 'branch' | 'verify';

export interface ComposerProps {
  draft: Draft;
  /** 種類が指示から推定した値のとき true（点線の札。押して決めると実線） */
  kindInferred: boolean;
  choices: { usable: AgentChoice[]; unusable: UnusableAgent[] };
  kinds: string[];
  branches: string[];
  verifyCommands: string[];
  busy: boolean;
  /** 動いている Agent 数と同時実行の上限 */
  running: number;
  limit: number;
  openMenu: ComposeMenu | null;
  error?: string;
  /** 設定が承認待ち。検証の選択に「承認待ち」を出す */
  approvalPending?: boolean;
  onReviewApproval?: () => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
  onChange: (patch: Partial<Draft>, by?: 'user') => void;
  onMenu: (m: ComposeMenu | null) => void;
  /** open が true なら開始してタスク画面へ */
  onStart: (open: boolean) => void;
}

const costOf = (c: AgentChoice['avgCost']) => (c ? `$${(Math.round(c.amount * 100) / 100).toFixed(2)}` : '不明');

/** 選択の箱。下に収まらなければ上へ出し、画面内に収める */
function Bubble({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  const left = 8;
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ left, top: 'calc(100% + 4px)', width });
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    const h = host.getBoundingClientRect();
    const vp = { width: window.innerWidth, height: window.innerHeight };
    const p = placeBubble({ left: h.left + left, top: h.top, width: 0, height: h.height }, { width, height: el.offsetHeight }, vp);
    const x = p.left - h.left;
    setStyle(p.side === 'above' ? { left: x, bottom: 'calc(100% + 4px)', width } : { left: x, top: 'calc(100% + 4px)', width });
  }, [width]);
  return <div ref={ref} className="popover" role="listbox" aria-label={label} style={style}>{children}</div>;
}

/** 入力欄1つ（設計書 8 章・見本 home.html の .composer）。題名の欄は無い */
export function Composer(p: ComposerProps) {
  const { draft, choices } = p;
  const cur = choices.usable.find((c) => c.agentKind === draft.agentKind && c.model === draft.model);
  const atLimit = p.running >= p.limit;
  const canStart = !!draft.prompt.trim() && !p.busy && !atLimit;
  const toggle = (m: ComposeMenu) => p.onMenu(p.openMenu === m ? null : m);
  const pick = (patch: Partial<Draft>) => { p.onChange(patch, 'user'); p.onMenu(null); };
  const verifyNote = p.approvalPending ? '承認待ち' : '';
  return (
    <form
      className="composer"
      style={{ position: 'relative' }}
      onSubmit={(e) => { e.preventDefault(); if (canStart) p.onStart(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && p.openMenu) { e.stopPropagation(); p.onMenu(null); } }}
    >
      {p.error && <div className="banner" role="alert"><span className="bt">{p.error}</span></div>}
      <textarea
        ref={p.textareaRef}
        className="composer-input"
        name="prompt"
        rows={2}
        aria-label="Agent への指示"
        placeholder="Agent への指示を書く。⌘↵ で開始"
        value={draft.prompt}
        onChange={(e) => p.onChange({ prompt: e.target.value })}
        onKeyDown={(e) => {
          const a = composeKey(e);
          if (a) { e.preventDefault(); if (canStart || !cur) p.onStart(a === 'startOpen'); }
        }}
      />
      <div className="composer-bar">
        <button type="button" className={`opt kind${p.kindInferred ? ' inferred' : ''}`} aria-haspopup="listbox" aria-expanded={p.openMenu === 'kind'} title="指示から推定しました。押すと変えられます" onClick={() => toggle('kind')}>
          <Tag className="icon-sm" aria-hidden="true" />{draft.kind || '種類'}<ChevronDown className="chev" aria-hidden="true" />
        </button>
        <button type="button" className="opt" aria-haspopup="listbox" aria-expanded={p.openMenu === 'agent'} style={cur ? undefined : { color: 'var(--status-waiting)' }} onClick={() => toggle('agent')}>
          <Bot className="icon-sm" aria-hidden="true" />
          {cur ? <><b>{cur.label}</b>· {cur.modelLabel}{cur.recommended && <span className="badge accent">推奨</span>}</> : 'Agent を選ぶ'}
          <ChevronDown className="chev" aria-hidden="true" />
        </button>
        <button type="button" className="opt" aria-haspopup="listbox" aria-expanded={p.openMenu === 'branch'} title="Base branch" onClick={() => toggle('branch')}>
          <GitBranch className="icon-sm" aria-hidden="true" /><span className="muted">Base branch</span><span className="mono">{draft.baseBranch || 'main'}</span><ChevronDown className="chev" aria-hidden="true" />
        </button>
        {p.approvalPending ? (
          <button type="button" className="opt" title="設定の承認待ち。押すと内容を確認できます" onClick={p.onReviewApproval}>
            <ListChecks className="icon-sm" aria-hidden="true" />検証: {verifyNote}
          </button>
        ) : p.verifyCommands.length > 1 ? (
          <button type="button" className="opt" aria-haspopup="listbox" aria-expanded={p.openMenu === 'verify'} title="検証コマンド" onClick={() => toggle('verify')}>
            <ListChecks className="icon-sm" aria-hidden="true" /><span className="mono">{draft.verifyCommand}</span><ChevronDown className="chev" aria-hidden="true" />
          </button>
        ) : draft.verifyCommand ? (
          <span className="opt static" title="検証コマンド（承認済みの verifyCommands の先頭）">
            <ListChecks className="icon-sm" aria-hidden="true" /><span className="mono">{draft.verifyCommand}</span>
          </span>
        ) : null}
        <span className="spacer" />
        <span className="composer-meta" style={atLimit ? { color: 'var(--status-waiting)' } : undefined} title={atLimit ? 'タスクを終えるか Discard すると始められます' : undefined}>
          {atLimit ? <>上限 <span className="num">{p.running} / {p.limit}</span></> : <>Agent <span className="num">{p.running} / {p.limit}</span> 実行中</>}
        </span>
        <span className="composer-meta"><span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span>開始</span>
        <button type="submit" className="btn primary icon-only composer-send" aria-label="開始" disabled={!canStart}>
          <ArrowUp className="icon-sm" aria-hidden="true" />
        </button>
      </div>
      {p.openMenu === 'kind' && (
        <Bubble label="種類" width={240}>
          {p.kinds.map((k) => (
            <button key={k} type="button" role="option" aria-selected={k === draft.kind} className={`combo${k === draft.kind ? ' on' : ''}`} onClick={() => pick({ kind: k })}>
              {k === draft.kind ? <Check className="icon-sm check" aria-hidden="true" /> : <span />}<span className="name">{k}</span>
            </button>
          ))}
        </Bubble>
      )}
      {p.openMenu === 'branch' && (
        <Bubble label="Base branch" width={280}>
          {p.branches.map((b) => (
            <button key={b} type="button" role="option" aria-selected={b === draft.baseBranch} className={`combo${b === draft.baseBranch ? ' on' : ''}`} onClick={() => pick({ baseBranch: b })}>
              {b === draft.baseBranch ? <Check className="icon-sm check" aria-hidden="true" /> : <span />}<span className="name mono">{b}</span>
            </button>
          ))}
        </Bubble>
      )}
      {p.openMenu === 'verify' && (
        <Bubble label="検証コマンド" width={320}>
          {p.verifyCommands.map((c) => (
            <button key={c} type="button" role="option" aria-selected={c === draft.verifyCommand} className={`combo${c === draft.verifyCommand ? ' on' : ''}`} onClick={() => pick({ verifyCommand: c })}>
              {c === draft.verifyCommand ? <Check className="icon-sm check" aria-hidden="true" /> : <span />}<span className="name mono">{c}</span>
            </button>
          ))}
        </Bubble>
      )}
      {p.openMenu === 'agent' && (
        <Bubble label="Agent · モデル" width={480}>
          <div className="combo-head"><span /><span>Agent · モデル</span><span className="r">件数</span><span className="r">合格率</span><span className="r">平均費用</span></div>
          {choices.usable.map((c) => {
            const on = c.agentKind === draft.agentKind && c.model === draft.model;
            return (
              <button key={`${c.agentKind}/${c.model}`} type="button" role="option" aria-selected={on} className={`combo${on ? ' on' : ''}`} onClick={() => pick({ agentKind: c.agentKind, model: c.model })}>
                {on ? <Check className="icon-sm check" aria-hidden="true" /> : <span />}
                <span className="name"><b>{c.label}</b>· {c.modelLabel}{c.recommended && <span className="badge accent">推奨</span>}</span>
                {c.count === null ? (
                  <span className="span3 muted">実績なし</span>
                ) : c.insufficient ? (
                  <><span className="r">{c.count}</span><span className="span3" style={{ gridColumn: '4/6' }}><span className="badge warn">実績不足</span></span></>
                ) : (
                  <><span className="r">{c.count}</span><span className="r">{pct(c.passRate)}</span><span className={`r${c.avgCost ? '' : ' muted'}`}>{c.avgCost ? costOf(c.avgCost) : '不明'}</span></>
                )}
              </button>
            );
          })}
          {choices.unusable.length > 0 && (
            <>
              <div className="combo-head"><span /><span>設定が要る</span></div>
              {choices.unusable.map((u) => (
                <div key={u.id} className="combo off" role="option" aria-disabled="true" aria-selected="false">
                  <span /><span className="name"><b>{u.label}</b></span>
                  <span className="span3">{u.reason}<a className="link" href={u.href}>設定<ArrowRight className="icon-sm" aria-hidden="true" /></a></span>
                </div>
              ))}
            </>
          )}
        </Bubble>
      )}
    </form>
  );
}
