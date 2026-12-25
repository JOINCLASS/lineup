import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, ChevronRight, Columns2, Copy, Ellipsis, FileCode, GitBranch, Keyboard, Search, Settings, Trash2 } from 'lucide-react';
import { IconButton } from './IconButton';
import { TASK_STATUS, StatusBadge, type TaskStatusKey } from '../taskStatus';
import type { Workspace } from '../types';
import { KEY_DEFS } from '../keyDefs';

/** Workspace の上の帯（設計 9.9）。タスク画面の page-head と同じ形: パンくず・ブランチの札・状態、右にアイコンボタンと「…」。エラーはここに出さない */
export function WorkspaceBar({ workspace, task, split = false, onPalette, onSearch, onSplit, onSettings, onHelp, onDelete, initialMenuOpen = false }: {
  workspace: Workspace;
  /** この Workspace のタスク。あれば題名をパンくずに出し、タスクへのリンクを置く */
  task?: { id: string; title: string; state?: string; status?: string; conflictResolved?: boolean } | null;
  split?: boolean;
  onPalette?: () => void;
  onSearch: () => void;
  onSplit?: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onDelete: () => void;
  initialMenuOpen?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(initialMenuOpen);
  const menuRef = useRef<HTMLDivElement>(null);
  const copy = () => void navigator.clipboard?.writeText(workspace.path).catch(() => {});
  const title = task?.title ?? (workspace.isMain ? 'リポジトリ本体' : workspace.branch);
  const state = task?.state && task.state in TASK_STATUS ? (task.state as TaskStatusKey) : null;

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
  const closeMenu = (restore: boolean) => {
    setMenuOpen(false);
    if (restore) document.querySelector<HTMLElement>('.ws-bar .more-menu > button')?.focus();
  };
  // 開くと先頭の行へフォーカス。外を押すと閉じる
  useEffect(() => {
    if (!menuOpen) return;
    items()[0]?.focus();
    const away = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.ws-bar .more-menu')) setMenuOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menuOpen]);
  const onMenuKey = (e: KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === 'Escape') {
      e.stopPropagation();
      closeMenu(true);
      return;
    } else if (e.key === 'Tab') {
      closeMenu(false);
      return;
    } else return;
    e.preventDefault();
  };
  const item = (label: string, Icon: typeof Copy, fn: () => void, o: { danger?: boolean; disabled?: boolean } = {}) => (
    <button
      type="button" role="menuitem" tabIndex={-1} className={o.danger ? 'menu-item danger' : 'menu-item'} disabled={o.disabled}
      onClick={() => {
        setMenuOpen(false);
        fn();
      }}
    >
      <Icon className="icon-sm" aria-hidden="true" />{label}
    </button>
  );

  return (
    <header className="page-head ws-bar">
      <nav className="crumb" aria-label="現在地">
        <a href="/workspaces">Workspaces</a>
        <ChevronRight className="icon-sm" aria-hidden="true" />
        <span className="here">{title}</span>
      </nav>
      {/* タスクの題名・リポジトリ本体のときだけ、ブランチを札で添える（ブランチ名が題名なら重ねない）。押すとパスをコピー */}
      {title !== workspace.branch && (
        <button type="button" className="branch-tag" title={`${workspace.path}（押すとパスをコピー）`} onClick={copy}>
          <GitBranch className="icon-sm" aria-hidden="true" /><span className="nm">{workspace.branch}</span>
        </button>
      )}
      {task?.status === 'conflict' && task.conflictResolved ? <StatusBadge state="waiting" label="Merge 待ち" /> : state && <StatusBadge state={state} />}
      <div className="head-actions">
        {task && <a className="btn ghost" href={`/tasks/${encodeURIComponent(task.id)}`}><ArrowUpRight className="icon-sm" aria-hidden="true" /><span className="bl">タスクを開く</span></a>}
        {onPalette && <IconButton className="btn icon-only" label="ファイルを開く" title={`ファイルを開く ${KEY_DEFS.quickOpen.keys[0]}`} icon={FileCode} onClick={onPalette} />}
        <IconButton className="btn icon-only" label="検索" title={`全体を検索 ${KEY_DEFS.search.keys[0]}`} icon={Search} onClick={onSearch} />
        {onSplit && <IconButton className="btn icon-only" label="エディタを左右に分ける" icon={Columns2} pressed={split} onClick={onSplit} />}
        <div className="more-menu">
          <button type="button" className="btn ghost icon-only" title="その他" aria-label="その他" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <Ellipsis className="icon" aria-hidden="true" />
          </button>
          <div className="menu-pop" role="menu" aria-label="その他" hidden={!menuOpen} ref={menuRef} onKeyDown={onMenuKey}>
            {item('パスをコピー', Copy, copy)}
            {item('Settings', Settings, onSettings)}
            {item('ショートカット一覧', Keyboard, onHelp)}
            <div className="menu-sep" role="separator" />
            {item('Workspace を削除', Trash2, onDelete, { danger: true, disabled: workspace.isMain })}
          </div>
        </div>
      </div>
    </header>
  );
}
