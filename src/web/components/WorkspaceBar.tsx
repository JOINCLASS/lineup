import { useState } from 'react';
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
      <button type="button" className="ghost" aria-label="パスをコピー" title="パスをコピー" onClick={copy}>コピー</button>
      <span className="ws-spacer" />
      <button type="button" aria-label="検索" title="全体検索" onClick={onSearch}>検索</button>
      <button type="button" aria-label="設定" title="設定" onClick={onSettings}>設定</button>
      <button type="button" aria-label="ショートカット一覧" title="ショートカット一覧" onClick={onHelp}>？</button>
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
