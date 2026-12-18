import { File, FileDiff, X } from 'lucide-react';
import { IconButton } from './IconButton';
import { DIFF_PREFIX, diffTabTitle, isDirty, type Tab } from '../editorState';

interface Props {
  tabs: Tab[];
  active: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
}

/** エディタのタブ（設計 9.9 の `.ed-tabs`）。× は選んだタブと乗ったタブだけ見え、保存していないタブは × の代わりに丸 */
export function EditorTabs({ tabs, active, onSelect, onClose }: Props) {
  const cur = tabs.find((t) => t.path === active);
  return (
    <div className="editor-tabs">
      <div className="tab-list">
        {tabs.map((t) => {
          const title = t.diff ? diffTabTitle(t.path.slice(DIFF_PREFIX.length)) : t.path.split('/').pop();
          const Icon = t.diff ? FileDiff : File;
          const dirty = isDirty(t);
          return (
            <span key={t.path} className={`tab${t.path === active ? ' active' : ''}${dirty ? ' is-dirty' : ''}`} title={t.diff ? t.path.slice(DIFF_PREFIX.length) : t.path}>
              <Icon className="icon-sm" aria-hidden="true" />
              <button type="button" className="tab-label" aria-current={t.path === active ? 'true' : undefined} onClick={() => onSelect(t.path)}>
                {title}
                {dirty && <span className="dirty" aria-label="未保存"> ●</span>}
              </button>
              <IconButton className="close" label={`${title}を閉じる`} icon={X} onClick={() => onClose(t.path)} />
            </span>
          );
        })}
      </div>
      {cur?.unsupported && <p className="empty">このファイルは開けません: {cur.unsupported}</p>}
    </div>
  );
}
