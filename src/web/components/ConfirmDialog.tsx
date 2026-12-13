import { Button } from './Button';
import { Modal } from './Modal';

/** 確認ダイアログ。Esc・外側クリックは取り消し。フォーカスは Modal が閉じ込める */
export function ConfirmDialog({ title, message, confirmLabel = 'OK', danger, onResult }: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onResult: (ok: boolean) => void;
}) {
  return (
    <Modal title={title} role="alertdialog" onClose={() => onResult(false)}>
      <p className="confirm-message">{message}</p>
      <div className="modal-actions">
        <Button onClick={() => onResult(false)}>キャンセル</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={() => onResult(true)}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
