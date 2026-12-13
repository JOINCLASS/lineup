import { useState } from 'react';
import { Copy, Keyboard, Search, Settings } from 'lucide-react';
import { IconButton } from './IconButton';
import { pathTail } from '../format';
import type { Workspace } from '../types';

/** 作業場バー: ブランチ・パス（末尾2段）・操作。エラーはここに出さない */
export function WorkspaceBar({ workspace, onSearch, onSettings, onHelp, onDelete, initialMenuOpen = false }: {
  workspace: Workspace;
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
      <span className="branch">{workspace.branch}</span>
      <span className="meta ws-path" title={workspace.path}>{pathTail(workspace.path)}</span>
      <IconButton label="パスをコピー" icon={Copy} onClick={copy} />
      <span className="ws-spacer" />
      <IconButton label="検索" icon={Search} onClick={onSearch} />
      <IconButton label="設定" icon={Settings} onClick={onSettings} />
      <IconButton label="ショートカット一覧" icon={Keyboard} onClick={onHelp} />
      <span className="ws-more">
        <button type="button" className="ghost" aria-label="その他" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>…</button>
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
