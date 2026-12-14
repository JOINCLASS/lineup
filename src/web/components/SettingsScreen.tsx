import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { SHORTCUTS } from '../paneState';
import { SETTINGS_SECTIONS, type SettingsSection } from '../route';
import { agentsBadgeCount, createLimitCommitter } from '../settingsState';
import { saveMaxConcurrent, type TaskOptions } from '../taskNewState';
import { notify } from '../toastState';
import type { TaskRow } from '../taskListState';
import type { AgentDetection, Workspace } from '../types';
import { AgentsScreen } from './AgentsScreen';
import { ApprovalBanner } from './ApprovalBanner';
import { TokenPersistSetting } from './ConfigTrustDialog';

type Api = ReturnType<typeof createApi>;

const LABELS: Record<SettingsSection, string> = { general: '一般', agents: 'Agents', tasks: 'タスク', 'config-files': '設定ファイル', keys: 'キー' };

/** 左の区分（Agents の右に橙の丸＝ログインが必要・不明の数、設定ファイルの右に青の丸＝承認待ち） */
export function SettingsNav({ section, agentsCount, pendingApproval }: { section: SettingsSection; agentsCount: number; pendingApproval: boolean }) {
  return (
    <nav className="subnav" aria-label="設定の区分">
      {SETTINGS_SECTIONS.map((s) => (
        <a key={s} className="nav-item" href={`/settings/${s}`} {...(s === section ? { 'aria-current': 'page' as const } : {})}>
          {LABELS[s]}
          {s === 'agents' && agentsCount > 0 && <span className="count-pill attn num" title="ログインが必要・不明の Agent">{agentsCount}</span>}
          {s === 'config-files' && pendingApproval && <span className="count-pill num" title="承認待ち">1</span>}
        </a>
      ))}
    </nav>
  );
}

/** 同時実行上限の行。入力は文字のまま持ち、確定（Enter・blur）は親が保存する */
export function TaskLimitView({ value, error, onChange, onCommit }: { value: string | number; error: string; onChange: (v: string) => void; onCommit?: (v: string) => void }) {
  return (
    <div className="set-row">
      <div>
        <div className="t"><label htmlFor="task-limit">同時実行上限</label></div>
        <div className="d">完了・Discard・停止以外のタスクの数（1〜16）。入力して確定するか、欄から出ると保存します。</div>
      </div>
      <div className="ctl num-wrap">
        <input
          id="task-limit"
          className="input num-field num"
          type="text"
          inputMode="numeric"
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onCommit?.(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onCommit?.((e.target as HTMLInputElement).value); }}
        />
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}

export function TaskLimitSetting({ api }: { api: Api }) {
  const [value, setValue] = useState('4');
  const [error, setError] = useState('');
  const [committer] = useState(() => createLimitCommitter({
    save: (n) => saveMaxConcurrent(api, n),
    onSaved: (n) => { setValue(String(n)); setError(''); },
    onError: setError,
  }));
  useEffect(() => {
    api.taskOptions().then((o) => setValue(String(o.maxConcurrentTasks)), () => {});
  }, [api]);
  return <TaskLimitView value={value} error={error} onChange={(v) => { setValue(v); setError(''); }} onCommit={(v) => committer.commit(v)} />;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="set-section" aria-labelledby={id}>
      <h2 className="set-h" id={id}>{title}</h2>
      <div className="set-list">{children}</div>
    </section>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div>
        <div className="t">{title}</div>
        {desc && <div className="d">{desc}</div>}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

function General({ api }: { api: Api }) {
  return (
    <>
      <Section id="g1" title="Agent の実行">
        <TaskLimitSetting api={api} />
      </Section>
      <Section id="g2" title="この Mac">
        <TokenPersistSetting api={api} />
      </Section>
      <p className="muted">この区分の設定はこの Mac だけに保存し、リポジトリの <span className="mono">workbench.config.json</span> には書きません。変えるとすぐに使われます。</p>
    </>
  );
}

function Tasks({ api }: { api: Api }) {
  const [opts, setOpts] = useState<TaskOptions | null>(null);
  useEffect(() => { api.taskOptions().then(setOpts, () => {}); }, [api]);
  return (
    <Section id="t1" title="タスクの種類と検証">
      <Row title="タスクの種類" desc="指示の言葉から種類を推定します。`workbench.config.json` に taskKinds があるときはそちらで決まります。">
        <a href="/settings/config-files">設定ファイル →</a>
      </Row>
      <Row title="同時に動かす Agent の上限" desc="一般で変えられます。">
        <span className="muted num">{opts ? opts.maxConcurrentTasks : '—'}</span>
      </Row>
    </Section>
  );
}

function ConfigFiles({ pendingApproval, onReview }: { pendingApproval: boolean; onReview: () => void }) {
  return (
    <>
      {pendingApproval && <ApprovalBanner onReview={onReview} />}
      <Section id="c1" title="設定ファイル">
        <Row title="workbench.config.json" desc={pendingApproval ? '変更があり、承認待ちです。承認するまで既定の Agent だけ使えます。' : '承認済みです。変更があれば、ここと上の帯でお知らせします。'}>
          <span className="muted">{pendingApproval ? '承認待ち' : '承認済み'}</span>
        </Row>
      </Section>
    </>
  );
}

function Keys() {
  const rows = [
    { keys: 'C / ⌘K', label: 'New task' },
    { keys: '⌘,', label: 'Settings' },
    { keys: '[', label: '左の欄を開閉（幅 1200 未満）' },
    { keys: 'J / K', label: 'タスクの移動' },
    ...SHORTCUTS,
  ];
  return (
    <Section id="k1" title="キー">
      {rows.map((r) => (
        <Row key={r.keys} title={r.label}><span className="kbd">{r.keys}</span></Row>
      ))}
    </Section>
  );
}

/** /settings/:section。左に区分、右に内容（ダイアログではなくページ） */
export function SettingsScreen({ api, section, tasks, workspaces, token, go, pendingApproval, onReviewApproval }: {
  api: Api;
  section: SettingsSection;
  tasks: TaskRow[];
  workspaces: Workspace[];
  token?: string;
  go: (path: string) => void | Promise<void>;
  pendingApproval: boolean;
  onReviewApproval: () => void;
}) {
  // agentsStatus の取得はここ 1 か所。Agents 画面へは props で渡し、変更は onAgentsChange で戻す
  const [agents, setAgents] = useState<AgentDetection[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  useEffect(() => {
    api.agentsStatus().then((r) => { setAgents(r.agents); setCheckedAt(Date.now()); }, (e) => notify.error(errorMessage(e)));
  }, [api]);
  const count = agentsBadgeCount(agents ?? []);
  const nav = <SettingsNav section={section} agentsCount={count} pendingApproval={pendingApproval} />;
  // Agents は自前の上の帯（再検出）を持つので、左の区分だけ渡す
  if (section === 'agents') {
    return <AgentsScreen api={api} tasks={tasks} workspaces={workspaces} token={token} go={go} nav={nav} agents={agents ?? []} checkedAt={checkedAt} onAgentsChange={(a) => { setAgents(a); setCheckedAt(Date.now()); }} />;
  }
  return (
    <>
      <header className="page-head">
        <nav className="crumb" aria-label="現在地">
          <a href="/settings/general">Settings</a>
          <ChevronRight className="icon-sm" aria-hidden="true" />
          <span className="here">{LABELS[section]}</span>
        </nav>
      </header>
      <div className="page-body">
        <div className="settings">
          {nav}
          <div className="settings-body">
            {section === 'general' && <General api={api} />}
            {section === 'tasks' && <Tasks api={api} />}
            {section === 'config-files' && <ConfigFiles pendingApproval={pendingApproval} onReview={onReviewApproval} />}
            {section === 'keys' && <Keys />}
          </div>
        </div>
      </div>
    </>
  );
}
