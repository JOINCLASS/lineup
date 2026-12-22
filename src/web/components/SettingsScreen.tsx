import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Minus, Monitor, Moon, Plus, Sun } from 'lucide-react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { settingsKeyRows } from '../keyDefs';
import { KeyTable } from './KeyTable';
import { SETTINGS_SECTIONS, type SettingsSection } from '../route';
import { agentsBadgeCount, createLimitCommitter } from '../settingsState';
import { saveMaxConcurrent, type TaskOptions } from '../taskNewState';
import { setThemePref, useThemePref, type ThemePref } from '../theme';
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

/** 同時実行上限の行（設計 7 章の数の入力 `.stepper`: − 値 ＋）。値の欄は直接入力でき、↑↓ と −・＋ は ±1 してすぐ保存する。範囲外のボタンは押せない */
export const LIMIT_MIN = 1;
export const LIMIT_MAX = 16;
export function TaskLimitView({ value, error, onChange, onCommit }: { value: string | number; error: string; onChange: (v: string) => void; onCommit?: (v: string) => void }) {
  const n = Number(value);
  const valid = Number.isInteger(n);
  // 直接入れた数は範囲内に収めてから保存する（数でないときはそのまま渡し、理由を出す）
  const commitTyped = (raw: string) => {
    const t = raw.trim();
    if (!/^-?\d+$/.test(t)) { onCommit?.(raw); return; }
    const c = String(Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, Number(t))));
    if (c !== raw) onChange(c);
    onCommit?.(c);
  };
  const step = (d: number) => {
    if (!valid) return;
    const next = Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, n + d));
    if (next === n) return;
    onChange(String(next));
    onCommit?.(String(next));
  };
  return (
    <div className="set-row">
      <div>
        <div className="t"><label htmlFor="task-limit">同時実行上限</label></div>
        <div className="d">Agent が動いているタスクの数（未解決の競合を含む。完了・Discard・停止は数えない。{LIMIT_MIN}〜{LIMIT_MAX}）。−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は範囲内に収めて、確定するか欄から出ると保存します。</div>
      </div>
      <div className="ctl num-wrap">
        <div className="stepper" aria-invalid={error ? true : undefined}>
          <button type="button" className="stepper-btn" aria-label="1 減らす" disabled={!valid || n <= LIMIT_MIN} onClick={() => step(-1)}><Minus className="icon-sm" aria-hidden="true" /></button>
          <input
            id="task-limit"
            className="v num num-field"
            type="text"
            inputMode="numeric"
            role="spinbutton"
            aria-valuemin={LIMIT_MIN}
            aria-valuemax={LIMIT_MAX}
            aria-valuenow={valid ? n : undefined}
            value={value}
            aria-invalid={error ? true : undefined}
            onChange={(e) => onChange(e.target.value)}
            onBlur={(e) => commitTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTyped((e.target as HTMLInputElement).value);
              else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(e.key === 'ArrowUp' ? 1 : -1); }
            }}
          />
          <button type="button" className="stepper-btn" aria-label="1 増やす" disabled={!valid || n >= LIMIT_MAX} onClick={() => step(1)}><Plus className="icon-sm" aria-hidden="true" /></button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}

export function TaskLimitSetting({ api }: { api: Api }) {
  const [value, setValue] = useState('4');
  const [error, setError] = useState('');
  // 一度でも触ったら、後から届く読み込みの値で入力を巻き戻さない（保存の途中の古い値が入っていた。12/16）
  const touched = useRef(false);
  const [committer] = useState(() => createLimitCommitter({
    save: (n) => saveMaxConcurrent(api, n),
    // 入力欄は使う人が決めた値のまま（範囲内に収めてから送るので保存結果と同じ）。応答の値で書き換えると、続けて変えたときに古い値へ戻って見えた
    onSaved: () => setError(''),
    onError: setError,
  }));
  useEffect(() => {
    api.taskOptions().then((o) => { if (!touched.current) setValue(String(o.maxConcurrentTasks)); }, () => {});
  }, [api]);
  return <TaskLimitView value={value} error={error} onChange={(v) => { touched.current = true; setValue(v); setError(''); }} onCommit={(v) => { touched.current = true; committer.commit(v); }} />;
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

const THEME_OPTIONS: Array<{ value: ThemePref; label: string; Icon: typeof Monitor }> = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

/** 外観（System / Light / Dark）。選ぶとすぐ反映・保存する */
export function ThemeSettingView({ value, onChange }: { value: ThemePref; onChange: (v: ThemePref) => void }) {
  return (
    <div className="set-row">
      <div>
        <div className="t">テーマ</div>
        <div className="d">Mac の設定に合わせるか、明るい／暗いを選びます。</div>
      </div>
      <div className="ctl">
        <div className="segmented" role="group" aria-label="外観">
          {THEME_OPTIONS.map(({ value: v, label, Icon }) => (
            <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => onChange(v)}>
              <Icon className="icon-sm" aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ThemeSetting() {
  return <ThemeSettingView value={useThemePref()} onChange={setThemePref} />;
}

function General({ api }: { api: Api }) {
  return (
    <>
      <Section id="g0" title="外観">
        <ThemeSetting />
      </Section>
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

export function TasksSection({ api }: { api: Api }) {
  const [opts, setOpts] = useState<TaskOptions | null>(null);
  useEffect(() => { api.taskOptions().then(setOpts, () => {}); }, [api]);
  return (
    <Section id="t1" title="タスクの種類と検証">
      <Row title="タスクの種類" desc="指示の言葉から種類を推定します。設定ファイルで種類を決めているときは、そちらが優先されます。">
        <span className="muted">{opts ? opts.taskKinds.join('・') : '—'}</span>
      </Row>
      <Row title="検証コマンド" desc="タスクの完了前に実行します。設定ファイルで決めます。">
        {opts && opts.verifyCommands.length > 0 ? <span className="mono">{opts.verifyCommands.join(' / ')}</span> : <span className="muted">{opts ? '未設定' : '—'}</span>}
        <a href="/settings/config-files">設定ファイル →</a>
      </Row>
      <Row title="同時に動かす Agent の上限" desc="一般で変えられます。">
        <span className="muted num">{opts ? opts.maxConcurrentTasks : '—'}</span>
      </Row>
    </Section>
  );
}

function ConfigFiles({ pendingApproval, hasPrevious, onReview }: { pendingApproval: boolean; hasPrevious?: boolean; onReview: () => void }) {
  return (
    <>
      {pendingApproval && <ApprovalBanner hasPrevious={hasPrevious} onReview={onReview} />}
      <Section id="c1" title="設定ファイル">
        <Row title="workbench.config.json" desc={pendingApproval ? '変更があり、承認待ちです。承認するまで既定の Agent だけ使えます。' : '承認済みです。変更があれば、ここと上の帯でお知らせします。'}>
          <span className="muted">{pendingApproval ? '承認待ち' : '承認済み'}</span>
        </Row>
      </Section>
    </>
  );
}

function Keys() {
  return (
    <Section id="k1" title="キー">
      <KeyTable rows={settingsKeyRows()} />
    </Section>
  );
}

/** /settings/:section。左に区分、右に内容（ダイアログではなくページ） */
export function SettingsScreen({ api, section, tasks, workspaces, token, go, pendingApproval, hasPrevious, onReviewApproval }: {
  api: Api;
  section: SettingsSection;
  tasks: TaskRow[];
  workspaces: Workspace[];
  token?: string;
  go: (path: string) => void | Promise<void>;
  pendingApproval: boolean;
  hasPrevious?: boolean;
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
            {section === 'tasks' && <TasksSection api={api} />}
            {section === 'config-files' && <ConfigFiles pendingApproval={pendingApproval} hasPrevious={hasPrevious} onReview={onReviewApproval} />}
            {section === 'keys' && <Keys />}
          </div>
        </div>
      </div>
    </>
  );
}
