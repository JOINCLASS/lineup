import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { createApi } from '../api';
import { approveTrust, needsApproval, rejectTrust, setTokenPersist, unreadableMessage } from '../configTrustState';
import { trustChanges } from '../settingsState';
import type { TrustStatus } from '../types';
import { Modal } from './Modal';

type Api = ReturnType<typeof createApi>;

/** 承認ダイアログ。設定の鍵名と JSON は出さず、「変更の一覧」を利用者の言葉で見せる */
export function ConfigTrustView({ status, onApprove, onReject, error }: { status: TrustStatus; onApprove: () => void; onReject: () => void; error?: string }) {
  const unreadable = unreadableMessage(status);
  if (unreadable) {
    return (
      <Modal
        title="設定ファイルを読めません"
        role="alertdialog"
        onClose={onReject}
        footer={<button type="button" className="btn ghost" data-initial-focus onClick={onReject}>閉じる<span className="kbd">Esc</span></button>}
      >
        <p role="alert">{unreadable}</p>
        {status.unreadableAt && <p>読めない位置: <span className="mono">{status.unreadableAt.line} 行目 {status.unreadableAt.column} 文字目</span></p>}
        <p className="muted"><span className="mono">workbench.config.json</span> を JSON として読めるように直すと、自動で読み直します。{status.previousContent ? '直るまでは前回承認した設定を使います。' : '直るまでタスクを始められません。'}</p>
      </Modal>
    );
  }
  if (!needsApproval(status)) return null;
  const groups = trustChanges(status);
  const changedCount = groups.reduce((n, g) => n + (g.changed?.filter(Boolean).length ?? 0), 0);
  return (
    <Modal
      title={status.previousContent ? '設定ファイルの変更を承認しますか' : '設定を承認しますか'}
      role="alertdialog"
      className="wide"
      onClose={onReject}
      footer={
        <>
          <button type="button" className="btn ghost" data-initial-focus onClick={onReject}>キャンセル<span className="kbd">Esc</span></button>
          <button type="button" className="btn primary" onClick={onApprove}><ShieldCheck className="icon-sm" aria-hidden="true" />承認する</button>
        </>
      }
    >
      <p>承認すると、下のコマンドを Lineup がこの Mac で実行できるようになります。リポジトリの <span className="mono">workbench.config.json</span> が定義しています。承認するまで、変わった Agent・モデル・検証コマンドは使えません（初めての承認では既定の Agent のみ）。</p>
      {status.previousContent && <p className="muted">前回の承認から変わった箇所: {changedCount} 件（「変更」の印）。印のない行は前回と同じです。</p>}
      <div className="change-list" aria-label="変更の一覧">
        {groups.map((g) => (
          <div key={g.title} className="change-group">
            <span className="k">{g.title}</span>
            {g.rows.map((r, i) => (
              <div key={i} className={g.changed?.[i] ? 'change changed' : 'change'} data-changed={g.changed?.[i] ? 'true' : undefined}>
                <code>{r}</code>
                {g.changed?.[i] && <span className="tag">変更</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="muted"><a href="/settings/config-files">ファイル全体を見る</a></p>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

/** トークンを保存する/しないの切り替え。トークンの値は受け取らず表示しない */
export function TokenPersistView({ persistToken, onChange, error }: { persistToken: boolean; onChange: (v: boolean) => void; error?: string }) {
  return (
    <div className="token-persist-setting">
      <div className="set-row">
        <div>
          <div className="t">トークンを保存する</div>
          <div className="d">この Mac にトークンを残し、次に開いたときの入力を省きます。</div>
        </div>
        <div className="ctl">
          <button type="button" className="switch" role="switch" aria-label="トークンを保存する" aria-pressed={persistToken} data-checked={persistToken ? 'true' : undefined} onClick={() => onChange(!persistToken)} />
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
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
  if (!status || !(status.unreadable || needsApproval(status))) return null;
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
