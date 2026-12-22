import { Button } from './Button';
import { Kbd } from './Kbd';
import { Modal } from './Modal';

export interface ConfirmChoice { value: string; label: string; help?: string }

/** 確認ダイアログ（見本 states.html）。Esc・外側クリックは取り消し。フォーカスは Modal が閉じ込める */
export function ConfirmDialog({ title, message, confirmLabel = 'OK', danger, extraLabel, choices, choice, choiceLabel = 'Merge の方式', onChoice, onResult }: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  extraLabel?: string;
  /** 方式の選択（例: Merge の早送り／マージコミット）。あるときだけラジオを出す */
  choices?: ConfirmChoice[];
  choice?: string;
  choiceLabel?: string;
  onChoice?: (value: string) => void;
  onResult: (ok: boolean | 'extra') => void;
}) {
  return (
    <Modal
      title={title}
      role="alertdialog"
      onClose={() => onResult(false)}
      footer={
        <>
          <Button variant="ghost" data-initial-focus onClick={() => onResult(false)}>キャンセル<Kbd>Esc</Kbd></Button>
          {extraLabel && <Button variant="secondary" onClick={() => onResult('extra')}>{extraLabel}</Button>}
          <Button variant={danger ? 'danger-solid' : 'primary'} onClick={() => onResult(true)}>{confirmLabel}</Button>
        </>
      }
    >
      <p>{message}</p>
      {choices && choices.length > 0 && (
        <div className="seg-control" role="radiogroup" aria-label={choiceLabel}>
          {choices.map((c) => (
            <button key={c.value} type="button" role="radio" aria-checked={choice === c.value} tabIndex={choice === c.value ? 0 : -1} className="seg" title={c.help} onClick={() => onChoice?.(c.value)}>{c.label}</button>
          ))}
        </div>
      )}
    </Modal>
  );
}
