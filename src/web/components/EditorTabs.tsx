import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import { DIFF_PREFIX, diffTabTitle, isDirty, type Tab } from '../editorState';

interface Props {
  tabs: Tab[];
  active: string | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
}

export function EditorTabs({ tabs, active, onSelect, onClose }: Props) {
  const cur = tabs.find((t) => t.path === active);
  return (
    <div className="editor-tabs">
      <div className="tabs">
        {tabs.map((t) => {
          const title = t.diff ? diffTabTitle(t.path.slice(DIFF_PREFIX.length)) : t.path.split('/').pop();
          return (
            <span key={t.path} className={t.path === active ? 'tab active' : 'tab'}>
              <button type="button" className="ghost tab-label" aria-current={t.path === active ? 'true' : undefined} onClick={() => onSelect(t.path)}>
                {title}
                {isDirty(t) && <span className="dirty"> ●</span>}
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
