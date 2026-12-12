import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { approveSetup, loadCreateOptions, submitCreate, type CreateForm, type PendingSetup } from '../createDialogState';
import type { TrustStatus } from '../types';
import { notify, SUCCESS } from '../toastState';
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
      <h2>作業場を作成</h2>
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
          元ブランチ
          <select value={form.baseBranch} onChange={(e) => onChange({ baseBranch: e.target.value })}>
            {branches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </label>
        <label>
          準備コマンド（任意・複数行可。未承認の内容は承認されるまで実行しません）
          <textarea value={form.setupCommands} rows={3} onChange={(e) => onChange({ setupCommands: e.target.value })} />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="primary" disabled={busy || !form.branch.trim()}>作成</button>
      </form>
      {trust && onApprove && onReject && <ConfigTrustView status={trust} onApprove={onApprove} onReject={onReject} />}
    </section>
  );
}

export function CreateWorkspaceDialog({ api, onCreated }: { api: Api; onCreated: () => void }) {
  const [branches, setBranches] = useState<string[]>([]);
  const [form, setForm] = useState<CreateForm>({ branch: '', baseBranch: '', setupCommands: '' });
  const [pending, setPending] = useState<PendingSetup>();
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
    <CreateWorkspaceView
      branches={branches}
      form={form}
      pending={pending}
      busy={busy}
      error={error}
      onChange={(p) => setForm((f) => ({ ...f, ...p }))}
      onSubmit={() => {
        setBusy(true);
        setError('');
        submitCreate(api, form)
          .then((r) => {
            setForm((f) => ({ ...f, branch: '' }));
            setPending(r.pending);
            notify.success(SUCCESS.create);
            onCreated();
          }, fail)
          .finally(() => setBusy(false));
      }}
      onApprove={() => {
        if (pending) approveSetup(api, pending).then(() => { setPending(undefined); onCreated(); }, fail);
      }}
      onReject={() => setPending(undefined)}
    />
  );
}
