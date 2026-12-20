import { helpRows, type ScreenId } from '../keyDefs';
import { Button } from './Button';
import { Kbd } from './Kbd';
import { KeyCaps } from './KeyCaps';
import { Modal } from './Modal';

export function ShortcutHelp({ onClose, screen = 'workspace' }: { onClose: () => void; screen?: ScreenId }) {
  return (
    <Modal title="ショートカット一覧" className="shortcut-help" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>閉じる<Kbd>Esc</Kbd></Button>}>
      <table>
        <tbody>
          {helpRows(screen).map((s) => (
            <tr key={s.label}>
              <td>
                <KeyCaps keys={s.keys} />
              </td>
              <td>{s.label}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
