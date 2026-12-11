import { SHORTCUTS } from '../paneState';

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal shortcut-help" role="dialog" aria-label="ショートカット一覧" onClick={(e) => e.stopPropagation()}>
        <h3>ショートカット一覧</h3>
        <table>
          <tbody>
            {SHORTCUTS.map((s) => (
              <tr key={s.keys}>
                <td>
                  <kbd>{s.keys}</kbd>
                </td>
                <td>{s.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={onClose}>
          閉じる (Esc)
        </button>
      </div>
    </div>
  );
}
