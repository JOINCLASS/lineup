import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { createApi } from '../api';
import { approveTrust, needsApproval, rejectTrust, setTokenPersist } from '../configTrustState';
import type { TrustStatus } from '../types';
import { Modal } from './Modal';

/** 準備コマンドは 1 行 1 件として分ける */
const setupLines = (s?: string | null) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

/** 承認前に見せるタスク設定（設定ファイルの本文から。price は models の中身として出る） */
const SETTING_KEYS = ['verifyCommands', 'models', 'taskKinds', 'maxConcurrentTasks', 'allowCustomModel', 'stats'];
function taskSettings(content?: string | null): Array<[string, string]> {
  if (!content) return [];
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    return SETTING_KEYS.filter((k) => parsed?.[k] !== undefined).map((k) => [k, JSON.stringify(parsed[k])]);
  } catch {
    return [];
  }
}

/** models は 1 件 1 行（Agent / モデル と、それ以外の項目＝price など）に整形する。配列でなければ null（そのまま出す） */
function modelLines(json: string): Array<{ name: string; rest: string }> | null {
  try {
    const list = JSON.parse(json) as unknown;
    if (!Array.isArray(list)) return null;
    return list.map((m) => {
      const { agentKind, model, ...others } = (m ?? {}) as Record<string, unknown>;
      const rest = Object.entries(others).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(' · ');
      return { name: [agentKind, model].filter((x) => typeof x === 'string' && x).join(' / ') || JSON.stringify(m), rest };
    });
  } catch {
    return null;
  }
}

/** 設定ファイルのキー名（verifyCommands などと同じく、そのままのキー名で見せる） */
const AGENTS_KEY = 'agents';

type Api = ReturnType<typeof createApi>;

export function ConfigTrustView({ status, onApprove, onReject, error }: { status: TrustStatus; onApprove: () => void; onReject: () => void; error?: string }) {
  if (!needsApproval(status)) return null;
  return (
    <Modal
      title="設定ファイルの変更を承認しますか"
      role="alertdialog"
      className="wide"
      onClose={onReject}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onReject}>キャンセル<span className="kbd">Esc</span></button>
          <button type="button" className="btn primary" onClick={onApprove}><ShieldCheck className="icon-sm" aria-hidden="true" />承認する</button>
        </>
      }
    >
      <p>承認すると、下のコマンドを Lineup がこの Mac で実行できるようになります。リポジトリの <span className="mono">workbench.config.json</span> が定義しています。承認するまで既定の Agent のみ使えます。</p>
      <div className="config-trust-setting"><strong>{AGENTS_KEY}</strong></div>
      <ul className="config-trust-commands">
        {status.agents.map((a) => (
          <li key={a.id}>
            <strong>{a.id}</strong>: <code>{[a.command, ...a.args].join(' ')}</code>
          </li>
        ))}
        {setupLines(status.setupCommands).map((c, i) => (
          <li key={`setup-${i}`}>
            <strong>Setup command</strong>: <code>{c}</code>
          </li>
        ))}
      </ul>
      {taskSettings(status.content).map(([key, value]) => (
        <div key={key} className="config-trust-setting">
          <strong>{key}</strong>
          {key === 'models' && modelLines(value) ? (
            <ul className="config-trust-models">
              {modelLines(value)!.map((m, i) => (
                <li key={i}>
                  <code>{m.name}</code>
                  {m.rest && <> <code>{m.rest}</code></>}
                </li>
              ))}
            </ul>
          ) : (
            <pre>{value}</pre>
          )}
        </div>
      ))}
      {error && <p className="error">{error}</p>}
    </Modal>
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
export function ConfigTrustDialog({ api, onApproved, onClose }: { api: Api; onApproved?: () => void; onClose?: () => void }) {
  const [status, setStatus] = useState<TrustStatus | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.configTrust().then(setStatus, () => setStatus(null));
  }, [api]);
  if (!needsApproval(status)) return null;
  const close = () => {
    setStatus(null);
    onClose?.();
  };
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
