import { SHORTCUTS } from '../paneState';
import { Modal } from './Modal';

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="ショートカット一覧" className="shortcut-help" onClose={onClose}>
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
      <div className="modal-actions">
        <button type="button" onClick={onClose}>
          閉じる (Esc)
        </button>
      </div>
    </Modal>
  );
}
