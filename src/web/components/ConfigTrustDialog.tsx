import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { approveTrust, needsApproval, rejectTrust, setTokenPersist } from '../configTrustState';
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
        {status.setupCommands && <pre className="config-trust-setup">{status.setupCommands}</pre>}
        {error && <p className="error">{error}</p>}
        <button type="button" className="primary" onClick={onApprove}>承認</button>
        <button type="button" onClick={onReject}>拒否</button>
      </div>
    </div>
  );
}

/** トークンを保存する/しないの切り替え。トークンの値は受け取らず表示しない */
export function TokenPersistView({ persistToken, onChange, error }: { persistToken: boolean; onChange: (v: boolean) => void; error?: string }) {
  return (
    <div className="token-persist-setting">
      <label>
        <input type="checkbox" checked={persistToken} onChange={(e) => onChange(e.target.checked)} />
        トークンを保存する
      </label>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** 設定 API の値を読み、切り替えを送る（既定は保存） */
export function TokenPersistSetting({ api }: { api: Api }) {
  const [persist, setPersist] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api.settings().then((s) => setPersist(s.persistToken), () => {});
  }, [api]);
  return (
    <TokenPersistView
      persistToken={persist}
      error={error}
      onChange={(v) =>
        void setTokenPersist(api, v).then(
          (r) => {
            setPersist(r);
            setError('');
          },
          (e) => setError((e as Error).message),
        )
      }
    />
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
