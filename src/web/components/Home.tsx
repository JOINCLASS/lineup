import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bot, ChevronDown, CircleCheck, CircleX, FileDiff, Filter, Search } from 'lucide-react';
import { KEY_DEFS, footerHints } from '../keyDefs';
import { taskElapsedMs, verifyOf } from '../../shared/task';
import { EQ_TITLE, paidCost, filterTasks, groupTasks, searchKeyAction, statusKeyOf, taskHref, type HomeFilter, type TaskRow } from '../taskListState';
import { TASK_STATUS, TaskStatusIcon } from '../taskStatus';
import { KeyCaps } from './KeyCaps';
import { ApprovalBanner } from './ApprovalBanner';
import { elapsedText } from '../../shared/format';

/** 承認待ちの帯は ApprovalBanner の 1 つだけ（全画面で共有） */
export { ApprovalBanner as ApprovalBand };

export const money = (t: TaskRow): string | null => {
  const c = paidCost(t);
  return c ? `${c.currency === 'USD' ? '$' : ''}${(Math.round(c.amount * 100) / 100).toFixed(2)}${c.currency === 'USD' ? '' : ` ${c.currency}`}` : null;
};

/** 定額（subscription）のタスクの API 換算の参考値。費用ではないので「≈」を付ける */
export const equivalent = (t: TaskRow): string | null => {
  const c = t.billing === 'subscription' ? (t.apiEquivalentCost ?? t.metrics?.apiEquivalentCost) : null;
  return c ? `≈${c.currency === 'USD' ? '$' : ''}${(Math.round(c.amount * 100) / 100).toFixed(2)}${c.currency === 'USD' ? '' : ` ${c.currency}`}` : null;
};

/** 完了グループで先に出す直近の件数。残りは「もっと見る」で開く */
const RECENT_DONE = 5;

function TaskRowView({ t, now, agentLabel, isNew, selected }: { t: TaskRow; now: number; agentLabel: (k: string) => string; isNew: boolean; selected: boolean }) {
  const key = statusKeyOf(t);
  const v = verifyOf(t) ?? t.verifyResult;
  const cost = money(t);
  const approx = cost ? null : equivalent(t);
  // 費用は実際の支払い。定額のタスクは「≈」付きの API 換算を控えめに出す
  const costCell = cost ? (
    <span className="cell r num">{cost}</span>
  ) : approx ? (
    <span className="cell r num muted" title={EQ_TITLE}>{approx}</span>
  ) : (
    <span className="cell r num muted" title="費用が取れていません">—</span>
  );
  const cls = ['row', isNew && 'new', selected && 'selected'].filter(Boolean).join(' ');
  const reasonColor = key === 'conflict' || key === 'stopped' ? { ['--reason-color' as string]: `var(--status-${key})` } : undefined;
  return (
    <a className={cls} href={taskHref(t.id)} role="listitem" aria-selected={selected || undefined} data-id={t.id} style={reasonColor}>
      <TaskStatusIcon state={key} />
      <span className="title"><span className="t" title={t.title}>{t.title}</span>{t.conflictResolved ? <span className="reason">解消済み · もう一度 Merge</span> : t.attentionReason && <span className="reason">{t.attentionReason}</span>}</span>
      <span className="cell c-kind"><span className="badge" title={t.kind}>{t.kind}</span></span>
      <span className="cell agent" title={`${agentLabel(t.agentKind)} · ${t.model || 'CLI の既定'}`}>
        <Bot className="icon-sm muted" aria-hidden="true" />
        <b>{agentLabel(t.agentKind)}</b>
        <span className="agent-model"><span className="agent-sep">· </span>{t.model || 'CLI の既定'}</span>
      </span>
      {t.changes && t.changes.files > 0 ? (
        <span className="cell num"><FileDiff className="icon-sm muted" aria-hidden="true" /> {t.changes.files} · <span className="add">+{t.changes.added}</span> <span className="del">−{t.changes.deleted}</span></span>
      ) : (
        <span className="cell muted">{key === 'working' || key === 'waiting' ? '—' : '変更なし'}</span>
      )}
      {v && t.verifyFreshness === 'stale' ? (
        <span className="cell c-verify verify s-stopped" data-testid="verify-stale" title="コードが変わったため、この検証結果は今のコードのものではありません。再実行が必要です"><CircleX className="icon-sm" aria-hidden="true" />古い</span>
      ) : v ? (
        <span className={`cell c-verify verify ${v.ok ? 's-done' : 's-stopped'}`}>{v.ok ? <CircleCheck className="icon-sm" aria-hidden="true" /> : <CircleX className="icon-sm" aria-hidden="true" />}{v.ok ? '合格' : '失敗'}</span>
      ) : (
        <span className="cell c-verify muted">—</span>
      )}
      <span className="cell r num">{elapsedText(taskElapsedMs(t, now))}</span>
      {costCell}
    </a>
  );
}

const sk = (width: number | string) => ({ width });

/** 読み込み中の行。本物と同じ .row（同じ列・高さ）で、値だけ骨組み */
function SkeletonRow() {
  return (
    <div className="row sk" role="listitem" aria-hidden="true">
      <span className="skeleton dot" />
      <span className="title"><span className="skeleton" style={sk('60%')} /></span>
      <span className="cell c-kind"><span className="skeleton" style={sk(48)} /></span>
      <span className="cell"><span className="skeleton" style={sk(96)} /></span>
      <span className="cell"><span className="skeleton" style={sk(64)} /></span>
      <span className="cell c-verify"><span className="skeleton" style={sk(32)} /></span>
      <span className="cell r"><span className="skeleton" style={sk(32)} /></span>
      <span className="cell r"><span className="skeleton" style={sk(32)} /></span>
    </div>
  );
}

function FilterMenu({ label, value, options, onPick }: { label: string; value?: string; options: Array<{ value: string; label: string }>; onPick: (v: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  // 開いている間: Esc・外側クリック・⌘K／? のダイアログを開くキーで閉じる（キーの判定は KEY_DEFS と同じ定義）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === KEY_DEFS.help.key || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === KEY_DEFS.commandPalette.key)) setOpen(false);
    };
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown, true);
    return () => { removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown, true); };
  }, [open]);
  return (
    <span ref={root} style={{ position: 'relative' }}>
      <button type="button" className="btn ghost" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Filter className="icon-sm" aria-hidden="true" />{value ? (options.find((o) => o.value === value)?.label ?? label) : label}
      </button>
      {open && (
        <div className="popover" role="listbox" aria-label={label} style={{ right: 0, top: 'calc(100% + 4px)', width: 220 }}>
          {[{ value: '', label: 'すべて' }, ...options].map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={(value ?? '') === o.value} className={`combo${(value ?? '') === o.value ? ' on' : ''}`} onClick={() => { onPick(o.value || undefined); setOpen(false); }}>
              <span /><span className="name">{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

export interface HomeViewProps {
  tasks: TaskRow[];
  now: number;
  agentLabel: (agentKind: string) => string;
  /** 常設の入力欄（使える Agent が無いときは null） */
  composer: ReactNode;
  /** 使える Agent が0のときの案内 */
  firstRun?: ReactNode;
  pendingApproval?: boolean;
  /** 前回承認した設定があるか（無ければ帯に「前回承認した設定のまま」と書かない） */
  hasPrevious?: boolean;
  onReviewApproval?: () => void;
  filter?: HomeFilter;
  onFilter?: (f: HomeFilter) => void;
  /** 絞り込みの選択肢 */
  agentKinds?: string[];
  taskKinds?: string[];
  newIds?: string[];
  selectedId?: string;
  /** 畳んでいるグループ（既定は Discard 済み） */
  collapsed?: string[];
  onToggleGroup?: (state: string) => void;
  showSearch?: boolean;
  /** 初回の取得前。入力欄・上の帯・列見出しはそのままに、行だけ骨組みにする */
  loading?: boolean;
}

/** ホーム（見本 home.html）。状態別グループの一覧と、上の常設入力欄 */
export function HomeView(p: HomeViewProps) {
  const filter = p.filter ?? { state: 'all' };
  const shown = filterTasks(p.tasks, filter);
  const collapsed = p.collapsed ?? ['discarded'];
  const [moreOpen, setMoreOpen] = useState(false);
  const count = (state: HomeFilter['state']) => filterTasks(p.tasks, { state }).length;
  /** 空・初回は、絞り込みも列見出しも下の帯も出さない（一覧が無いので） */
  const empty = !p.loading && (!!p.firstRun || p.tasks.length === 0);
  const chip = (state: 'all' | 'active' | 'done', label: string) => (
    <button type="button" className="chip" aria-pressed={(filter.state ?? 'all') === state} onClick={() => p.onFilter?.({ ...filter, state })}>
      {label} <span className="n num">{count(state)}</span>
    </button>
  );
  return (
    <>
      <header className="page-head">
        <h1 className="page-title">Tasks</h1>
        {!empty && (
          <div className="filters" role="radiogroup" aria-label="絞り込み">
            {chip('all', 'すべて')}{chip('active', '進行中')}{chip('done', '完了')}
          </div>
        )}
        {!empty && <div className="head-actions">
          <FilterMenu label="Agent" value={filter.agentKind} options={(p.agentKinds ?? []).map((k) => ({ value: k, label: p.agentLabel(k) }))} onPick={(v) => p.onFilter?.({ ...filter, agentKind: v })} />
          <FilterMenu label="種類" value={filter.kind} options={(p.taskKinds ?? []).map((k) => ({ value: k, label: k }))} onPick={(v) => p.onFilter?.({ ...filter, kind: v })} />
          {p.showSearch && (
            <input className="filter-input" name="filter" aria-label="題名で絞り込む" placeholder="題名で絞り込む" autoFocus value={filter.text ?? ''} onKeyDown={(e) => { if (searchKeyAction(e.key) === 'close') { e.preventDefault(); e.stopPropagation(); p.onFilter?.({ ...filter, text: undefined }); } }} onChange={(e) => p.onFilter?.({ ...filter, text: e.target.value })} />
          )}
          <button type="button" className="btn ghost icon-only" aria-label="題名で絞り込む" title="題名で絞り込む  /" onClick={() => p.onFilter?.({ ...filter, text: filter.text ?? '' })}>
            <Search className="icon-sm" aria-hidden="true" />
          </button>
        </div>}
      </header>
      {p.firstRun ? (
        <div className="page-body">{p.firstRun}</div>
      ) : (
        <>
          {p.pendingApproval && <ApprovalBanner hasPrevious={p.hasPrevious} onReview={p.onReviewApproval} />}
          <section className="home-compose" aria-label="New task">{p.composer}</section>
          <div className="page-body" role="list" aria-label="タスク">
            {!empty && (
              <div className="list-head">
                <span /><span>題名</span><span className="c-kind">種類</span><span>Agent · モデル</span><span>Diff</span><span className="c-verify">検証</span><span className="r">経過</span><span className="r">費用</span>
              </div>
            )}
            {p.loading && [0, 1, 2, 3, 4].map((i) => <SkeletonRow key={i} />)}
            {!p.loading && groupTasks(shown).map((g) => {
              const closed = collapsed.includes(g.state);
              return (
                <Fragment key={g.state}>
                  <div className={`group-head${closed ? ' closed' : ''}`}>
                    <button type="button" className="group-toggle" aria-expanded={!closed} onClick={() => p.onToggleGroup?.(g.state)}>
                      <ChevronDown className="icon-sm chev" aria-hidden="true" />
                      <TaskStatusIcon state={g.state} />{TASK_STATUS[g.state].label}<span className="gcount num">{g.items.length}</span>
                    </button>
                  </div>
                  {!closed && (g.state === 'done' && !moreOpen ? g.items.slice(0, RECENT_DONE) : g.items).map((t) => (
                    <TaskRowView key={t.id} t={t} now={p.now} agentLabel={p.agentLabel} isNew={!!p.newIds?.includes(t.id)} selected={p.selectedId === t.id} />
                  ))}
                  {!closed && g.state === 'done' && !moreOpen && g.items.length > RECENT_DONE && (
                    <div className="more-row"><button type="button" className="btn ghost" onClick={() => setMoreOpen(true)}>もっと見る（あと {g.items.length - RECENT_DONE} 件）</button></div>
                  )}
                </Fragment>
              );
            })}
            {!p.loading && shown.length === 0 && <p className="muted" style={{ padding: 'var(--space-6)', margin: 0, fontSize: 'var(--text-base)' }}>{p.tasks.length === 0 ? 'まだタスクがありません。上の欄に指示を書いて ⌘↵ で始めます。' : '条件に合うタスクがありません。'}</p>}
          </div>
        </>
      )}
      {!empty && (
        <footer className="list-foot">
          {footerHints().map((h) => (
            <span key={h.label}><KeyCaps keys={h.keys} />{h.label}</span>
          ))}
        </footer>
      )}
    </>
  );
}
