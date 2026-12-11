import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { approveTrust, needsApproval, rejectTrust } from '../configTrustState';
import type { TrustStatus } from '../types';

type Api = ReturnType<typeof createApi>;

export function ConfigTrustView({ status, onApprove, onReject, error }: { status: TrustStatus; onApprove: () => void; onReject: () => void; error?: string }) {
  if (!needsApproval(status)) return null;
  return (
    <div className="config-trust-backdrop">
      <div className="config-trust-dialog" role="alertdialog" aria-label="設定の承認">
        <p>このリポジトリの workbench.config.json が次のコマンドを定義しています。承認するまで既定の種別のみ使えます。</p>
        <ul className="config-trust-commands">
          {status.agents.map((a) => (
            <li key={a.id}>
              <strong>{a.id}</strong>: <code>{[a.command, ...a.args].join(' ')}</code>
            </li>
          ))}
        </ul>
        {error && <p className="error">{error}</p>}
        <button type="button" onClick={onApprove}>承認</button>
        <button type="button" className="danger" onClick={onReject}>拒否</button>
      </div>
    </div>
  );
}

/** 未承認の設定があるときだけモーダルを出す。承認・拒否のどちらでも閉じる */
export function ConfigTrustDialog({ api, onApproved }: { api: Api; onApproved?: () => void }) {
  const [status, setStatus] = useState<TrustStatus | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.configTrust().then(setStatus, () => setStatus(null));
  }, [api]);
  if (!needsApproval(status)) return null;
  const close = () => setStatus(null);
  return (
    <ConfigTrustView
      status={status}
      error={error}
      onApprove={() =>
        void approveTrust(api, status).then(
          () => {
            close();
            onApproved?.();
          },
          (e) => setError((e as Error).message),
        )
      }
      onReject={() => rejectTrust(close)}
    />
  );
}
