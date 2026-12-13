import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { Select } from './Select';
import { applyRecommendation, emptyForm, modelsFor, recommendText, submitTask, withAgentKind, type TaskForm, type TaskOptions } from '../taskNewState';
import type { RecommendResult } from '../statsViewState';

type Api = ReturnType<typeof createApi>;

export function TaskNewView({ options, branches, form, error, busy, recommend, onChange, onSubmit, onCancel }: {
  options: TaskOptions;
  recommend?: RecommendResult | null;
  branches: string[];
  form: TaskForm;
  error: string;
  busy: boolean;
  onChange: (f: TaskForm) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const set = (p: Partial<TaskForm>) => onChange({ ...form, ...p });
  const kind = options.kinds.find((k) => k.id === form.agentKind);
  const models = modelsFor(options, form.agentKind);
  const chosen = models.find((m) => m.model === form.model);
  const hasModel = !!(form.customModel.trim() || models.some((m) => m.model === form.model));
  return (
    <section className="task-new">
      <h2>新しいタスク</h2>
      <form className="stack-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <label>題名<input name="title" value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>指示文<textarea name="prompt" rows={5} value={form.prompt} onChange={(e) => set({ prompt: e.target.value })} /></label>
        <label>種類
          <Select name="kind" value={form.kind} onChange={(v) => set({ kind: v })} options={options.taskKinds.map((k) => ({ value: k, label: k }))} />
        </label>
        {recommend && <p className="recommend-line">{recommendText(options, recommend)}</p>}
        <label>Agent
          <Select
            name="agentKind" value={form.agentKind} onChange={(v) => onChange(withAgentKind(options, form, v))}
            options={options.kinds.map((k) => ({ value: k.id, label: `${k.label}${k.installed ? '' : `（${k.reason ?? '未導入'}）`}`, disabled: !k.installed }))}
          />
        </label>
        {kind && !kind.installed && <p className="error">{kind.reason ?? '未導入'}</p>}
        <label>モデル
          <Select name="model" value={form.model} onChange={(v) => set({ model: v })} options={models.map((m) => ({ value: m.model, label: m.label }))} />
        </label>
        {chosen?.description && <p className="hint">{chosen.description}</p>}
        {options.allowCustomModel && (
          <label>モデル名を直接入力（一覧に無い場合）
            <input name="customModel" value={form.customModel} onChange={(e) => set({ customModel: e.target.value })} />
          </label>
        )}
        <label>Base branch
          <Select name="baseBranch" value={form.baseBranch} onChange={(v) => set({ baseBranch: v })} options={branches.map((b) => ({ value: b, label: b }))} />
        </label>
        <label>検証コマンド（任意）
          <Select name="verifyCommand" value={form.verifyCommand} onChange={(v) => set({ verifyCommand: v })} options={[{ value: '', label: 'なし' }, ...options.verifyCommands.map((c) => ({ value: c, label: c }))]} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>キャンセル</button>
          <button type="submit" className="primary" disabled={busy || !form.title.trim() || !form.prompt.trim() || !kind?.installed || !hasModel}>作成</button>
        </div>
      </form>
    </section>
  );
}

/** /tasks/new。作成できたら onCreated に遷移先を渡す */
export function TaskNew({ api, onCreated, onCancel }: { api: Api; onCreated: (href: string) => void; onCancel: () => void }) {
  const [options, setOptions] = useState<TaskOptions | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [form, setForm] = useState<TaskForm | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recommend, setRecommend] = useState<RecommendResult | null>(null);
  const kind = form?.kind;
  // 種類を選ぶたびに推奨を取り、あれば種別・モデルを初期選択にする（なければ変えない）
  useEffect(() => {
    if (!kind || !options) return;
    let live = true;
    api.statsRecommend(kind)
      .then((r) => {
        if (!live) return;
        setRecommend(r);
        setForm((f) => (f ? applyRecommendation(options, f, r) : f));
      })
      .catch(() => { if (live) setRecommend(null); });
    return () => { live = false; };
  }, [api, kind, options]);
  useEffect(() => {
    Promise.all([api.taskOptions(), api.branches()])
      .then(([o, b]) => {
        setOptions(o);
        setBranches(b.branches);
        setForm(emptyForm(o, b.current ?? b.branches[0] ?? ''));
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [api]);
  if (!options || !form) return error ? <p className="error">{error}</p> : <p className="empty">読み込み中…</p>;
  return (
    <TaskNewView
      options={options} branches={branches} form={form} error={error} busy={busy} recommend={recommend} onChange={setForm} onCancel={onCancel}
      onSubmit={() => {
        setBusy(true);
        void submitTask(api, form).then((r) => {
          setBusy(false);
          if (r.ok) onCreated(r.href);
          else setError(r.error);
        });
      }}
    />
  );
}
