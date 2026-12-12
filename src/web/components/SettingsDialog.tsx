import type { createApi } from '../api';
import { TokenPersistSetting } from './ConfigTrustDialog';
import { Modal } from './Modal';

type Api = ReturnType<typeof createApi>;

/** 設定ダイアログ。トークン保存の切り替えをここに集約する */
export function SettingsDialog({ api, open, onClose }: { api: Api; open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal title="設定" className="settings-dialog" onClose={onClose}>
      <TokenPersistSetting api={api} />
      <div className="modal-actions">
        <button type="button" onClick={onClose}>閉じる</button>
      </div>
    </Modal>
  );
}
