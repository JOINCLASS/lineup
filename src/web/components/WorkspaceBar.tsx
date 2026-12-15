import { useState } from 'react';
import { ArrowLeft, Copy, Keyboard, Search, Settings } from 'lucide-react';
import { IconButton } from './IconButton';
import { pathTail } from '../format';
import type { Workspace } from '../types';

/** 作業場バー: ブランチ・パス（末尾2段）・操作。エラーはここに出さない */
export function WorkspaceBar({ workspace, task, onSearch, onSettings, onHelp, onDelete, initialMenuOpen = false }: {
  workspace: Workspace;
  /** この Workspace のタスク。あればタスクへ戻るリンクを出す */
  task?: { id: string; title: string } | null;
  onSearch: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onDelete: () => void;
  initialMenuOpen?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(initialMenuOpen);
  const copy = () => void navigator.clipboard?.writeText(workspace.path).catch(() => {});
  return (
    <div className="ws-bar">
      {task ? (
        <a className="task-back" href={`/tasks/${encodeURIComponent(task.id)}`} title="タスクへ戻る"><ArrowLeft className="icon-sm" aria-hidden="true" />{task.title}</a>
      ) : (
        <span className="branch">{workspace.branch}</span>
      )}
      <span className="meta ws-path" title={workspace.path}>{pathTail(workspace.path)}</span>
      <IconButton label="パスをコピー" icon={Copy} onClick={copy} />
      <span className="ws-spacer" />
      <IconButton label="検索" icon={Search} onClick={onSearch} />
      <IconButton label="設定" icon={Settings} onClick={onSettings} />
      <IconButton label="ショートカット一覧" icon={Keyboard} onClick={onHelp} />
      <span className="ws-more">
        <button type="button" className="ghost" title="その他" aria-label="その他" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>…</button>
        {menuOpen && (
          <div className="ws-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              className="danger"
              disabled={workspace.isMain}
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            >
              削除
            </button>
          </div>
        )}
      </span>
    </div>
  );
}
