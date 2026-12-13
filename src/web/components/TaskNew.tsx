import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { Select } from './Select';
import { ApprovalBanner } from './TaskList';
import { checkTaskModel } from '../../shared/models';
import { needsApproval } from '../configTrustState';
import { applyRecommendation, emptyForm, modelsFor, recommendText, submitTask, withAgentKind, type TaskForm, type TaskOptions } from '../taskNewState';
import { costText, pct, type RecommendResult, type StatsRow } from '../statsViewState';

type Api = ReturnType<typeof createApi>;

export function TaskNewView({ options, branches, form, error, busy, recommend, stats = [], pendingAgents, onReviewApproval, onChange, onSubmit, onCancel }: {
  /** 承認帯の「内容を見て承認」で承認ダイアログを開く */
  onReviewApproval?: () => void;
  options: TaskOptions;
  recommend?: RecommendResult | null;
  /** 種類で絞った実績（ラジオ表に出す） */
  stats?: StatsRow[];
  /** 設定が承認待ちのとき、設定由来の Agent の id（承認待ちでなければ undefined） */
  pendingAgents?: string[];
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
  const custom = form.customModel.trim();
  const rule = checkTaskModel(form.agentKind, custom || form.model);
  const hasModel = rule.ok && !!(custom || models.some((m) => m.model === form.model));
  const reasonOf = (id: string, installed: boolean, reason?: string) =>
    pendingAgents?.includes(id) ? '設定の承認待ち（承認すると選べます）' : installed ? '' : reason ?? '未導入';
  const stat = (agentKind: string, model: string) => stats.find((r) => r.agentKind === agentKind && r.model === model);
  return (
    <section className="task-new">
      <h2>新しいタスク</h2>
      {pendingAgents && <ApprovalBanner onReview={onReviewApproval} />}
      <form className="stack-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <div className="task-new-cols">
          <div className="task-new-main">
            <label>題名<input name="title" value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
            <label>指示文<textarea name="prompt" rows={8} value={form.prompt} onChange={(e) => set({ prompt: e.target.value })} /></label>
            <label>種類
              <Select name="kind" value={form.kind} onChange={(v) => set({ kind: v })} options={options.taskKinds.map((k) => ({ value: k, label: k }))} />
            </label>
            <label>Base branch
              <Select name="baseBranch" value={form.baseBranch} onChange={(v) => set({ baseBranch: v })} options={branches.map((b) => ({ value: b, label: b }))} />
            </label>
            <label>検証コマンド（任意）
              <Select name="verifyCommand" value={form.verifyCommand} onChange={(v) => set({ verifyCommand: v })} options={[{ value: '', label: 'なし' }, ...options.verifyCommands.map((c) => ({ value: c, label: c }))]} />
            </label>
          </div>
          <div className="task-new-agents">
            {recommend && <p className="recommend-line">{recommendText(options, recommend)}</p>}
            <table className="radio-table" aria-label="Agent">
              <thead><tr><th scope="col"><span className="sr-only">選択</span></th><th scope="col">Agent</th><th scope="col">状況</th></tr></thead>
              <tbody>
                {options.kinds.map((k) => {
                  const why = reasonOf(k.id, k.installed, k.reason);
                  return (
                    <tr key={k.id} className={why ? 'disabled' : ''}>
                      <td><input type="radio" name="agentKind" value={k.id} checked={form.agentKind === k.id} disabled={!!why} onChange={() => onChange(withAgentKind(options, form, k.id))} aria-label={k.label} /></td>
                      <td>{k.label}</td>
                      <td className="reason">{why}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <table className="radio-table" aria-label="モデル">
              <thead><tr><th scope="col"><span className="sr-only">選択</span></th><th scope="col">モデル</th><th scope="col">件数</th><th scope="col">合格率</th><th scope="col">平均費用</th></tr></thead>
              <tbody>
                {models.map((m) => {
                  const r = stat(m.agentKind, m.model);
                  return (
                    <tr key={m.model}>
                      <td><input type="radio" name="model" value={m.model} checked={!custom && form.model === m.model} onChange={() => set({ model: m.model, customModel: '' })} aria-label={m.label} /></td>
                      <td>{m.label}</td>
                      <td>{r ? r.count : '—'}</td>
                      <td>{r ? pct(r.passRate) : '—'}</td>
                      <td>{r?.avgCost ? costText(r.avgCost) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {chosen?.description && <p className="hint">{chosen.description}</p>}
            {options.allowCustomModel && (
              <label>モデル名を直接入力（一覧に無い場合）
                <input name="customModel" value={form.customModel} onChange={(e) => set({ customModel: e.target.value })} />
              </label>
            )}
            {kind && !kind.installed && <p className="error">{kind.reason ?? '未導入'}</p>}
            {!rule.ok && <p className="error">{rule.reason}</p>}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>キャンセル</button>
          <button type="submit" className="primary" disabled={busy || !form.title.trim() || !form.prompt.trim() || !kind?.installed || !!pendingAgents?.includes(form.agentKind) || !hasModel}>作成</button>
        </div>
      </form>
    </section>
  );
}

/** /tasks/new。作成できたら onCreated に遷移先を渡す */
export function TaskNew({ api, onCreated, onCancel, onReviewApproval, approvalVersion = 0 }: { api: Api; onCreated: (href: string) => void; onCancel: () => void; onReviewApproval?: () => void; approvalVersion?: number }) {
  const [options, setOptions] = useState<TaskOptions | null>(null);
  const [branches, setBranches] = useState<string[]>([]);
  const [form, setForm] = useState<TaskForm | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recommend, setRecommend] = useState<RecommendResult | null>(null);
  const [stats, setStats] = useState<StatsRow[]>([]);
  const [pendingAgents, setPendingAgents] = useState<string[] | undefined>(undefined);
  const kind = form?.kind;
  // 種類を選ぶたびに推奨を取り、あれば種別・モデルを初期選択にする（なければ変えない）
  useEffect(() => {
    if (!kind || !options) return;
    let live = true;
    api.statsModels(kind).then((r) => { if (live) setStats(r); }).catch(() => { if (live) setStats([]); });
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
    api.configTrust().then((s) => setPendingAgents(needsApproval(s) ? s.agents.map((a) => a.id) : undefined)).catch(() => {});
  }, [api]);
  // 承認ダイアログで承認したら、帯と設定由来の Agent の選択可否を取り直す
  useEffect(() => {
    if (!approvalVersion) return;
    api.taskOptions().then(setOptions).catch(() => {});
    api.configTrust().then((s) => setPendingAgents(needsApproval(s) ? s.agents.map((a) => a.id) : undefined)).catch(() => {});
  }, [api, approvalVersion]);
  if (!options || !form) return error ? <p className="error">{error}</p> : <p className="empty">読み込み中…</p>;
  return (
    <TaskNewView
      options={options} branches={branches} form={form} error={error} busy={busy} recommend={recommend} stats={stats} pendingAgents={pendingAgents} onReviewApproval={onReviewApproval} onChange={setForm} onCancel={onCancel}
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
