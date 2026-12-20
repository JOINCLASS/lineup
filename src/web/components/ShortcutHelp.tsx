import { helpGroups, type ScreenId } from '../keyDefs';
import { Button } from './Button';
import { Kbd } from './Kbd';
import { KeyCaps } from './KeyCaps';
import { Modal } from './Modal';

function Group({ title, rows }: { title: string; rows: ReturnType<typeof helpGroups>['here'] }) {
  return (
    <section data-group={title}>
      <h3 className="help-group">{title}</h3>
      {rows.length === 0 ? (
        <p className="help-empty">この画面だけで効くキーはありません</p>
      ) : (
        <table>
          <tbody>
            {rows.map((s) => (
              <tr key={s.label}>
                <td>
                  <KeyCaps keys={s.keys} />
                </td>
                <td>{s.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function ShortcutHelp({ onClose, screen = 'workspace' }: { onClose: () => void; screen?: ScreenId }) {
  const { here, everywhere } = helpGroups(screen);
  return (
    <Modal title="ショートカット一覧" className="shortcut-help" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>閉じる<Kbd>Esc</Kbd></Button>}>
      <Group title="この画面" rows={here} />
      <Group title="どこでも" rows={everywhere} />
    </Modal>
  );
}
