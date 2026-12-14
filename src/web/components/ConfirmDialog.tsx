import { Button } from './Button';
import { Kbd } from './Kbd';
import { Modal } from './Modal';

/** 確認ダイアログ（見本 states.html）。Esc・外側クリックは取り消し。フォーカスは Modal が閉じ込める */
export function ConfirmDialog({ title, message, confirmLabel = 'OK', danger, extraLabel, onResult }: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  extraLabel?: string;
  onResult: (ok: boolean | 'extra') => void;
}) {
  return (
    <Modal
      title={title}
      role="alertdialog"
      onClose={() => onResult(false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => onResult(false)}>キャンセル<Kbd>Esc</Kbd></Button>
          {extraLabel && <Button variant="secondary" onClick={() => onResult('extra')}>{extraLabel}</Button>}
          <Button variant={danger ? 'danger-solid' : 'primary'} onClick={() => onResult(true)}>{confirmLabel}</Button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}
