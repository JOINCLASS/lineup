import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { saveMaxConcurrent } from '../taskNewState';
import { TokenPersistSetting } from './ConfigTrustDialog';
import { Modal } from './Modal';
import { ApprovalBanner } from './ApprovalBanner';

type Api = ReturnType<typeof createApi>;

/** 同時実行上限の入力欄 */
export function TaskLimitView({ value, error, onChange }: { value: number; error: string; onChange: (n: number) => void }) {
  return (
    <div className="task-limit-setting">
      <label>
        同時実行上限（完了・Discard・止まった以外のタスクの数）
        <input type="number" min={1} max={100} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </label>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export function TaskLimitSetting({ api }: { api: Api }) {
  const [value, setValue] = useState(4);
  const [error, setError] = useState('');
  useEffect(() => {
    api.taskOptions().then((o) => setValue(o.maxConcurrentTasks), () => {});
  }, [api]);
  return (
    <TaskLimitView
      value={value}
      error={error}
      onChange={(n) => {
        setValue(n);
        void saveMaxConcurrent(api, n).then(
          (saved) => { setValue(saved); setError(''); },
          (e) => setError(errorMessage(e)),
        );
      }}
    />
  );
}

/** 設定ダイアログ。トークン保存の切り替えと同時実行上限をここに集約する */
export function SettingsDialog({ api, open, onClose, pendingApproval = false, onReviewApproval }: { api: Api; open: boolean; onClose: () => void; pendingApproval?: boolean; onReviewApproval?: () => void }) {
  if (!open) return null;
  return (
    <Modal title="設定" className="settings-dialog" onClose={onClose}>
      {pendingApproval && <ApprovalBanner onReview={onReviewApproval} />}
      <TokenPersistSetting api={api} />
      <TaskLimitSetting api={api} />
      <div className="modal-actions">
        <button type="button" onClick={onClose}>閉じる</button>
      </div>
    </Modal>
  );
}
