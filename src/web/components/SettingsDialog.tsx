import type { createApi } from '../api';
import { TokenPersistSetting } from './ConfigTrustDialog';

type Api = ReturnType<typeof createApi>;

/** 設定ダイアログ。トークン保存の切り替えをここに集約する */
export function SettingsDialog({ api, open, onClose }: { api: Api; open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="config-trust-backdrop" onClick={onClose}>
      <div className="settings-dialog" role="dialog" aria-label="設定" onClick={(e) => e.stopPropagation()}>
        <h3>設定</h3>
        <TokenPersistSetting api={api} />
        <button type="button" onClick={onClose}>閉じる</button>
      </div>
    </div>
  );
}
