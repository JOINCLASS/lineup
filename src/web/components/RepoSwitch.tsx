import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, FolderOpen } from 'lucide-react';
import { pathTail } from '../format';
import { KeyCaps } from './KeyCaps';

/** Electron の preload が渡す、リポジトリの切り替え（Web 単体では無い） */
interface RepoBridge {
  listRepos: () => Promise<{ current: string | null; recent: string[] }>;
  openRepo: (path?: string) => void;
}

function bridge(): RepoBridge | undefined {
  const b = (globalThis as { lineupElectron?: Partial<RepoBridge> }).lineupElectron;
  return b?.listRepos && b.openRepo ? (b as RepoBridge) : undefined;
}

const baseName = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p;

/**
 * 左の欄の上のリポジトリ名。押すと最近のリポジトリと「リポジトリを開く…」を出す（12/18 CEO「セレクトアイコンをクリックしても反応しない」）。
 * 切り替えは Electron のアプリだけの機能なので、Web 単体では名前だけを出す（押せる見た目にしない）
 */
export function RepoSwitch({ repoName }: { repoName: string }) {
  const api = bridge();
  const [open, setOpen] = useState(false);
  const [repos, setRepos] = useState<{ current: string | null; recent: string[] }>({ current: null, recent: [] });
  // 左の欄は横にはみ出した分を隠すので、メニューは窓に対して置く（ボタンの真下・左揃え）
  const [at, setAt] = useState({ top: 0, left: 0 });
  const wrap = useRef<HTMLDivElement>(null);
  const items = () => Array.from(document.querySelectorAll<HTMLElement>('.repo-menu [role="menuitem"]'));
  const close = (restore: boolean) => {
    setOpen(false);
    if (restore) wrap.current?.querySelector<HTMLElement>('.repo-switch')?.focus();
  };
  useEffect(() => {
    if (!open || !api) return;
    let live = true;
    api.listRepos().then((r) => { if (live) setRepos(r); }).catch(() => {});
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.repo-menu')) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => { live = false; document.removeEventListener('mousedown', away); };
  }, [open]);
  // 一覧が届いたら先頭の行へフォーカス
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open, repos]);
  // 取得前は偽の名前を出さず骨格にする
  if (!repoName) return <div className="repo-switch static" aria-busy="true" aria-label="リポジトリを読み込み中"><span className="skeleton" style={{ width: 96, height: 14 }} /></div>;
  const label = (
    <>
      <span className="repo-mark">{repoName.slice(0, 1).toUpperCase()}</span>
      <span className="repo-name" title={repoName}>{repoName}</span>
    </>
  );
  if (!api) return <div className="repo-switch static">{label}</div>;
  const onKey = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === 'Escape') { e.stopPropagation(); close(true); return; }
    else if (e.key === 'Tab') { close(false); return; }
    else return;
    e.preventDefault();
  };
  const pick = (path?: string) => {
    close(false);
    api.openRepo(path);
  };
  const recent = repos.recent.length > 0 ? repos.recent : repos.current ? [repos.current] : [];
  return (
    <div className="repo-menu-wrap" ref={wrap}>
      <button type="button" className="repo-switch" aria-haspopup="menu" aria-expanded={open} aria-label={`リポジトリ: ${repoName}（切り替え）`} onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ top: r.bottom + 4, left: Math.max(8, r.left) });
          setOpen((o) => !o);
        }}>
        {label}
        <ChevronDown className="icon-sm muted" aria-hidden="true" />
      </button>
      {open && createPortal(
        <div className="menu-pop repo-menu" role="menu" aria-label="リポジトリ" onKeyDown={onKey} style={{ top: at.top, left: at.left }}>
          {recent.length > 0 && <div className="menu-label">最近のリポジトリ</div>}
          {recent.map((r) => {
            const cur = r === repos.current;
            return (
              <button key={r} type="button" role="menuitem" tabIndex={-1} className="menu-item repo-item" aria-current={cur || undefined} title={r} onClick={() => (cur ? close(true) : pick(r))}>
                <span className="repo-mark">{baseName(r).slice(0, 1).toUpperCase()}</span>
                <span className="repo-item-text"><span className="n">{baseName(r)}</span><span className="p">{pathTail(r)}</span></span>
                {cur && <Check className="icon-sm check" aria-label="今のリポジトリ" />}
              </button>
            );
          })}
          {recent.length > 0 && <div className="menu-sep" role="separator" />}
          <button type="button" role="menuitem" tabIndex={-1} className="menu-item" onClick={() => pick()}>
            <FolderOpen className="icon-sm" aria-hidden="true" />リポジトリを開く…<KeyCaps keys={['⌘', 'O']} />
          </button>
        </div>
        , document.body)}
    </div>
  );
}
