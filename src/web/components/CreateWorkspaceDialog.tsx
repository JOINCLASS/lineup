import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { loadCreateOptions, submitCreate, type CreateForm, type PendingSetup } from '../createDialogState';
import type { TrustStatus } from '../types';
import { notify, SUCCESS } from '../toastState';
import { Modal } from './Modal';
import { ConfigTrustView } from './ConfigTrustDialog';

type Api = ReturnType<typeof createApi>;

export function CreateWorkspaceView({ branches, form, pending, busy, error, onChange, onSubmit, onApprove, onReject }: {
  branches: string[];
  form: CreateForm;
  pending?: PendingSetup;
  busy?: boolean;
  error?: string;
  onChange: (p: Partial<CreateForm>) => void;
  onSubmit: () => void;
  onApprove?: () => void;
  onReject?: () => void;
}) {
  const trust: TrustStatus | null = pending
    ? { required: true, approved: false, hash: pending.hash, content: null, agents: [], setupCommands: pending.commands }
    : null;
  return (
    <section className="create-dialog">
      <form
        className="stack-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <label>
          ブランチ名（新規または既存）
          <input value={form.branch} onChange={(e) => onChange({ branch: e.target.value })} />
        </label>
        <label>
          Base branch
          <select value={form.baseBranch} onChange={(e) => onChange({ baseBranch: e.target.value })}>
            {branches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          Setup command（任意・複数行可。未承認の内容は承認されるまで実行しません）
          <textarea value={form.setupCommands} rows={3} onChange={(e) => onChange({ setupCommands: e.target.value })} />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="primary" disabled={busy || !form.branch.trim()}>作成</button>
      </form>
      {trust && onApprove && onReject && <ConfigTrustView status={trust} onApprove={onApprove} onReject={onReject} />}
    </section>
  );
}

/** 作業場の作成モーダル。作成できたら onCreated に作業場の id を渡す */
export function CreateWorkspaceDialog({ api, onCreated, onCancel }: { api: Api; onCreated: (workspaceId: string) => void; onCancel: () => void }) {
  const [branches, setBranches] = useState<string[]>([]);
  const [form, setForm] = useState<CreateForm>({ branch: '', baseBranch: '', setupCommands: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    loadCreateOptions(api).then(
      (o) => {
        setBranches(o.branches);
        setForm((f) => ({ ...f, baseBranch: o.baseBranch, setupCommands: o.setupCommands }));
      },
      (e) => setError((e as Error).message),
    );
  }, [api]);
  // フォーム内に出したエラーは、右下の通知には重ねて出さない
  const fail = (e: unknown) => setError((e as Error).message);
  return (
    <Modal title="Workspace を作成" onClose={onCancel}>
      <CreateWorkspaceView
        branches={branches}
        form={form}
        busy={busy}
        error={error}
        onChange={(p) => setForm((f) => ({ ...f, ...p }))}
        onSubmit={() => {
          setBusy(true);
          setError('');
          // 準備コマンドの承認は、移った先の作業場の画面で聞く
          submitCreate(api, form)
            .then((r) => {
              notify.success(SUCCESS.create);
              onCreated(r.workspace.id);
            }, fail)
            .finally(() => setBusy(false));
        }}
      />
    </Modal>
  );
}
