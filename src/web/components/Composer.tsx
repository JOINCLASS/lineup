import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { placeBubble } from '../bubbleState';
import { ArrowRight, ArrowUp, Bot, Check, ChevronDown, Clock, GitBranch, ListChecks, Tag } from 'lucide-react';
import { composeKey, limitNoticeFor, orderedChoices, type AgentChoice, type Draft, type RecentLimits, type UnusableAgent } from '../composeState';
import { pct } from '../statsViewState';
import { concurrencyLabel } from '../../shared/concurrency';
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
  /** 同時実行の title（内訳つき）。無ければ「同時実行 n / 上限」だけ */
  runningTitle?: string;
  limit: number;
  /** 種別ごとの直近 5 時間の上限ヒット。選んだ定額の Agent が当たっていれば入力欄の下に知らせる */
  recentLimits?: RecentLimits;
  openMenu: ComposeMenu | null;
  error?: string;
  /** 設定が承認待ち。検証の選択に「承認待ち」を出す */
  approvalPending?: boolean;
  /** 承認待ちで開始を断られる Agent の id。モデルの一覧で「承認待ち」の印を付ける */
  unapprovedAgents?: string[];
  onReviewApproval?: () => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
  /** Agent の検出・設定の読み込み中。入力欄は先に出して書けるようにし、開始だけ止める */
  loading?: boolean;
  /** 「⌘↵ 開始」を下の列に出さない（浮く入力欄は下の帯に出すので重ねない） */
  hideStartHint?: boolean;
  /** 入力欄で Esc を押したとき（指定すると入力欄を離れる。浮く入力欄では未指定で、Esc は閉じる操作になる） */
  onEscape?: () => void;
  onChange: (patch: Partial<Draft>, by?: 'user') => void;
  onMenu: (m: ComposeMenu | null) => void;
  /** open が true なら開始してタスク画面へ */
  onStart: (open: boolean) => void;
}

/** 承認待ちの Agent に付ける断り（未導入と同じく無効にする） */
export const PENDING_TITLE = '設定が承認待ちのため、この Agent は使えません。設定を承認すると選べます';

const costOf = (c: AgentChoice['avgCost']) => (c ? `$${(Math.round(c.amount * 100) / 100).toFixed(2)}` : '不明');

/** 選択の箱。下に収まらなければ上へ出し、画面内に収める */
function Bubble({ label, width, children, activeId }: { label: string; width: number; children: ReactNode; activeId?: string }) {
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
    // 上にも下にも入りきらないときは、広い側へ出して高さを収める（中はスクロール）
    const roomBelow = vp.height - (h.top + h.height + 4) - 8;
    const roomAbove = h.top - 4 - 8;
    const natural = el.scrollHeight;
    const side = natural <= roomBelow ? 'below' : natural <= roomAbove ? 'above' : roomBelow >= roomAbove ? 'below' : 'above';
    const maxHeight = natural > (side === 'below' ? roomBelow : roomAbove) ? Math.max(120, side === 'below' ? roomBelow : roomAbove) : undefined;
    setStyle(side === 'above' ? { left: x, bottom: 'calc(100% + 4px)', width, maxHeight } : { left: x, top: 'calc(100% + 4px)', width, maxHeight });
  }, [width]);
  return <div ref={ref} className="popover" role="listbox" aria-label={label} aria-activedescendant={activeId} tabIndex={-1} style={style}>{children}</div>;
}

/** 選択の箱は、箱とそれを開いたボタンの外を押すと閉じる（箱が開いている間だけ置く） */
function CloseOnOutsideDown({ onClose }: { onClose: () => void }) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest('[role="listbox"], .composer-bar .opt')) return;
      latest.current();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  return null;
}

/** 入力欄の下の上限の知らせ 1 行（ホームと浮く入力欄で共通。送信は止めない） */
export function LimitNotice({ resetsAt }: { resetsAt: string }) {
  const d = new Date(resetsAt);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return <div className="limit-notice" role="status"><Clock className="icon-sm" aria-hidden="true" /><span>この Agent は {hhmm} まで上限で止まっていました</span></div>;
}

/** 入力欄1つ（設計書 8 章・見本 home.html の .composer）。題名の欄は無い */
export function Composer(p: ComposerProps) {
  const { draft, choices } = p;
  const cur = choices.usable.find((c) => c.agentKind === draft.agentKind && c.model === draft.model);
  const notice = p.loading ? null : limitNoticeFor(cur, p.recentLimits, Date.now());
  const atLimit = p.running >= p.limit;
  const canStart = !p.loading && !!draft.prompt.trim() && !p.busy && !atLimit;
  const toggle = (m: ComposeMenu) => p.onMenu(p.openMenu === m ? null : m);
  const pick = (patch: Partial<Draft>) => { p.onChange(patch, 'user'); p.onMenu(null); };
  const verifyNote = p.approvalPending ? '承認待ち' : '';
  const agentPlaceholder = p.loading ? <span className="muted">Agent を確認中…</span> : 'Agent を選ぶ';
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
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && !p.openMenu && p.onEscape) { e.preventDefault(); p.onEscape(); return; }
          const a = composeKey(e);
          if (a) { e.preventDefault(); if (!p.loading && (canStart || !cur)) p.onStart(a === 'startOpen'); }
        }}
      />
      <div className="composer-bar">
        <button type="button" className={`opt kind${p.kindInferred ? ' inferred' : ''}`} aria-haspopup="listbox" aria-expanded={p.openMenu === 'kind'} title="指示から推定しました。押すと変えられます" onClick={() => toggle('kind')}>
          <Tag className="icon-sm" aria-hidden="true" />{draft.kind || (p.loading ? <span className="opt-sk" aria-label="読み込み中" /> : '種類')}<ChevronDown className="chev" aria-hidden="true" />
        </button>
        <button type="button" className="opt" aria-haspopup="listbox" aria-expanded={p.openMenu === 'agent'} disabled={p.loading} style={cur || p.loading ? undefined : { color: 'var(--status-waiting)' }} onClick={() => toggle('agent')}>
          <Bot className="icon-sm" aria-hidden="true" />
          {cur && !p.loading ? <><b>{cur.label}</b>· {cur.modelLabel}{cur.recommended && <span className="badge accent">推奨</span>}</> : agentPlaceholder}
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
        <span className="composer-meta agents-count" style={atLimit ? { color: 'var(--status-waiting)' } : undefined} title={[p.runningTitle ?? concurrencyLabel(p.running, p.limit), atLimit ? 'タスクを終えるか Discard すると始められます' : ''].filter(Boolean).join(' · ')}>
          {concurrencyLabel(p.running, p.limit)}
        </span>
        {!p.hideStartHint && <span className="composer-meta"><span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span> 開始</span>}
        <button type="submit" className="btn primary icon-only composer-send" aria-label="開始" disabled={!canStart}>
          <ArrowUp className="icon-sm" aria-hidden="true" />
        </button>
      </div>
      {atLimit && <div className="limit-notice" role="status"><Clock className="icon-sm" aria-hidden="true" /><span>同時に動かせる上限（{p.limit} 件）に達しています。どれかが終わるか止めると始められます</span></div>}
      {notice && <LimitNotice resetsAt={notice.resetsAt} />}
      {p.openMenu && <CloseOnOutsideDown onClose={() => p.onMenu(null)} />}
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
      {p.openMenu === 'agent' && <AgentMenu draft={draft} choices={choices} unapproved={p.unapprovedAgents} onPick={(c) => pick({ agentKind: c.agentKind, model: c.model })} />}
    </form>
  );
}

/** Agent · モデルの listbox。推奨の行が先頭。↑↓ で動かし Enter で選ぶ（フォーカスは入力欄・ボタンに残し aria-activedescendant で示す） */
function AgentMenu({ draft, choices, unapproved = [], onPick }: { draft: Draft; choices: ComposerProps['choices']; unapproved?: string[]; onPick: (c: AgentChoice) => void }) {
  const listId = useId();
  const rows = orderedChoices(choices.usable);
  const [active, setActive] = useState(() => Math.max(0, rows.findIndex((c) => c.agentKind === draft.agentKind && c.model === draft.model)));
  const latest = useRef({ rows, active, onPick });
  latest.current = { rows, active, onPick };
  const unapprovedRef = useRef(unapproved);
  unapprovedRef.current = unapproved;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const { rows: r, active: a, onPick: pickRow } = latest.current;
      if (r.length === 0 || e.isComposing) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        setActive((cur) => (e.key === 'ArrowDown' ? Math.min(r.length - 1, cur + 1) : Math.max(0, cur - 1)));
      } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey && r[a] && !unapprovedRef.current.includes(r[a].agentKind)) {
        e.preventDefault(); e.stopPropagation();
        pickRow(r[a]);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  const optId = (i: number) => `${listId}-opt-${i}`;
  return (
        <Bubble label="Agent · モデル" width={480} activeId={optId(active)}>
          <div className="combo-head"><span /><span>Agent · モデル</span><span className="r">件数</span><span className="r">合格率</span><span className="r">平均費用</span></div>
          {rows.map((c, i) => {
            const on = c.agentKind === draft.agentKind && c.model === draft.model;
            const pending = unapproved.includes(c.agentKind);
            return (
              <button key={`${c.agentKind}/${c.model}`} id={optId(i)} type="button" tabIndex={-1} role="option" aria-selected={on} aria-disabled={pending || undefined} title={pending ? PENDING_TITLE : undefined} className={`combo${on ? ' on' : ''}${pending ? ' off' : ''}${i === active ? ' active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => { if (!pending) onPick(c); }}>
                {on ? <Check className="icon-sm check" aria-hidden="true" /> : <span />}
                <span className="name"><b>{c.label}</b>· {c.modelLabel}{c.recommended && <span className="badge accent">推奨</span>}{c.billing === 'subscription' && <span className="badge">{typeof c.apiEqAvg === 'number' ? `定額（≈$${c.apiEqAvg.toFixed(2)} API 換算）` : '定額'}</span>}{pending && <span className="badge warn">承認待ち</span>}</span>
                {c.count === null ? (
                  <span className="span3 muted">実績なし</span>
                ) : c.insufficient ? (
                  <><span className="r">{c.count}</span><span className="span3" style={{ gridColumn: '4/6' }}><span className="badge warn">実績不足</span></span></>
                ) : (
                  <><span className="r">{c.count}</span><span className="r">{pct(c.passRate)}</span><span className={`r${c.avgCost ? '' : ' muted'}`}>{c.avgCost ? costOf(c.avgCost) : c.billing === 'subscription' ? (typeof c.apiEqAvg === 'number' ? `≈$${c.apiEqAvg.toFixed(2)}` : '定額') : '不明'}</span></>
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
  );
}
