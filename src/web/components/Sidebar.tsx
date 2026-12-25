import { RepoSwitch } from './RepoSwitch';
import { ChartColumn, FolderGit2, ListTodo, Plus, Search, Settings, ShieldCheck, WifiOff } from 'lucide-react';
import type { Route } from '../route';
import { EQ_TITLE } from '../taskListState';
import { concurrencyBreakdown, sideGroups, todayCost, todayEquivalent } from '../sidebarState';
import { TaskStatusIcon } from '../taskStatus';
import type { TaskRow } from '../taskListState';
import { taskHref } from '../taskListState';
import type { Workspace } from '../types';
import { workspaceCount } from '../workspaceCount';
import { concurrencyTitle, type ConcurrencyBreakdown } from '../../shared/concurrency';

export interface SidebarProps {
  tasks?: TaskRow[];
  /** 件数の表示にだけ使う。一覧は出さない */
  workspaces?: Workspace[];
  route?: Route;
  /** リポジトリ名（リポジトリ切替の表示） */
  repoName?: string;
  /** 同時実行の上限（maxConcurrentTasks） */
  /** サーバーが数えた、Agent が動いているタスクの数 */
  running?: number;
  /** サーバーが数と同じ関数で作った内訳（無ければ一覧から数える） */
  breakdown?: ConcurrencyBreakdown;
  limit?: number;
  onSearch?: () => void;
  /** 左下の ?（キー表を開く） */
  onHelp?: () => void;
  /** 設定ファイルが承認待ちのとき「設定の承認待ち」を出す */
  pendingApproval?: boolean;
  onReviewApproval?: () => void;
  /** 1200 未満で [ により 240px に開いているか */
  open?: boolean;
  /** 裏の通信が切れているとき左の欄の下に出す（トーストにしない） */
  disconnected?: boolean;
  /** /api/repo が未取得（名前を出さず骨格にする） */
  repoLoading?: boolean;
  /** タスク・Workspace の一覧が未取得（件数を出さない） */
  countsLoading?: boolean;
}

/** 左の欄（幅 240px、全画面で同じ。設計書 2.2）。Workspace の一覧と New workspace は置かない */
export function Sidebar({ tasks = [], workspaces = [], route, repoName = 'repository', running = 0, breakdown, limit = 4, onSearch, onHelp, pendingApproval = false, onReviewApproval, open = false, disconnected = false, repoLoading = false, countsLoading = false }: SidebarProps) {
  const current = (on: boolean) => (on ? ({ 'aria-current': 'page' } as const) : {});
  const cost = todayCost(tasks);
  const eq = todayEquivalent(tasks);
  const bd = breakdown ?? concurrencyBreakdown(tasks);
  const slots =Math.max(1, limit);
  const nav = [
    { href: '/', label: 'Tasks', Icon: ListTodo, count: countsLoading ? undefined : tasks.length, on: route?.page === 'dashboard' || route?.page === 'task' },
    { href: '/stats', label: 'Stats', Icon: ChartColumn, count: undefined, on: route?.page === 'stats' },
    { href: '/workspaces', label: 'Workspaces', Icon: FolderGit2, count: countsLoading ? undefined : workspaceCount(workspaces, tasks), on: route?.page === 'workspaces' || route?.page === 'workspace' },
  ];
  return (
    <aside className="sidebar" aria-label="サイドバー" data-open={open ? 'true' : undefined}>
      <div className="titlebar">
        <RepoSwitch repoName={repoLoading ? '' : repoName} />
        <button type="button" className="btn ghost icon-only side-search" title="コマンド ⌘K" aria-label="コマンド" onClick={onSearch}>
          <Search className="icon" aria-hidden="true" />
        </button>
      </div>
      <div className="side-body">
        <a className="btn primary md block new-task" href="/tasks/new">
          <Plus className="icon" aria-hidden="true" /><span className="nl">New task</span><span className="kbd">C</span>
        </a>
        {nav.map(({ href, label, Icon, count, on }) => (
          <a key={href} className="nav-item" href={href} {...current(on)}>
            <Icon className="icon" aria-hidden="true" /><span className="nl">{label}</span>
            {count !== undefined && <span className="count num">{count}</span>}
          </a>
        ))}
        {pendingApproval && (
          <button type="button" className="nav-item" data-approve="1" onClick={onReviewApproval} title="設定ファイルの変更を確認して承認します">
            <ShieldCheck className="icon" aria-hidden="true" /><span className="nl">設定の承認待ち</span><span className="count-pill attn num">1</span>
          </button>
        )}
        {sideGroups(tasks).map((g) => (
          <div className="side-group" key={g.title}>
            <div className="side-group-title"><span>{g.title}</span><span className={`count-pill${g.attn ? ' attn' : ''} num`}>{g.items.length}</span></div>
            {g.items.map(({ task, state }) => (
              <a key={task.id} className="side-task" href={taskHref(task.id)} title={task.title} {...current(route?.page === 'task' && route.id === task.id)}>
                <TaskStatusIcon state={state} /><span className="t">{task.title}</span>{state === 'conflict' && <span className="side-tag">競合</span>}
              </a>
            ))}
          </div>
        ))}
      </div>
      <div className="side-foot">
        <div>
          <div className="capacity" title={`${concurrencyTitle(running, limit, bd)}${cost !== null ? ` · 今日 $${cost.toFixed(2)}` : ''}${eq !== null ? ` · ${cost !== null ? '定額' : '今日'} ≈$${eq.toFixed(2)}（API 換算）` : ''}`}>
            <span className="cap-l">同時実行 <span className="num">{running} / {limit}</span></span>
            {cost !== null && <span className="num muted cap-today">今日 ${cost.toFixed(2)}</span>}
            {cost === null && eq !== null && <span className="num muted cap-today" title={EQ_TITLE}>今日 ≈${eq.toFixed(2)}</span>}
          </div>
          {cost !== null && eq !== null && <div className="cap-eq num muted" title={EQ_TITLE}>定額 ≈${eq.toFixed(2)}</div>}
          <div className="capacity-bar" style={{ ['--slots' as string]: slots }}>
            {Array.from({ length: slots }, (_, i) => <i key={i} className={i < running ? 'on' : undefined} />)}
          </div>
        </div>
        {disconnected && (
          <div className="conn-line" role="status" title="接続が切れました · 再接続中" aria-label="接続が切れました · 再接続中"><WifiOff className="icon-sm" aria-hidden="true" /><span className="nl">接続が切れました · 再接続中</span></div>
        )}
        <div className="side-foot-row">
          <a className="nav-item foot-settings" href="/settings/general" title="Settings  ⌘," aria-label="Settings" {...current(route?.page === 'settings')}>
            <Settings className="icon" aria-hidden="true" /><span className="nl">Settings</span>
          </a>
          <span className="nl muted brand" style={{ flex: 'none', fontSize: 'var(--text-sm)' }}>Lineup</span>
          <button type="button" className="kbds help-key" title="ショートカット一覧" aria-label="ショートカット一覧" onClick={onHelp}><span className="kbd">?</span></button>
        </div>
      </div>
    </aside>
  );
}
