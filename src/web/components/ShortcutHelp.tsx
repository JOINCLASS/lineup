import { helpRows } from '../keyDefs';
import { KeyCaps } from './KeyCaps';
import { Modal } from './Modal';

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="ショートカット一覧" className="shortcut-help" onClose={onClose}>
      <table>
        <tbody>
          {helpRows().map((s) => (
            <tr key={s.label}>
              <td>
                <KeyCaps keys={s.keys} />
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
