import { isDirty, type Tab } from '../editorState';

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
        {tabs.map((t) => (
          <span key={t.path} className={t.path === active ? 'tab active' : 'tab'} onClick={() => onSelect(t.path)}>
            {t.path.split('/').pop()}
            {isDirty(t) && <span className="dirty"> ●</span>}
            <span
              className="close"
              onClick={(e) => {
                e.stopPropagation();
                onClose(t.path);
              }}
            >
              {' '}×
            </span>
          </span>
        ))}
      </div>
      {cur?.unsupported && <p className="empty">このファイルは開けません: {cur.unsupported}</p>}
    </div>
  );
}
