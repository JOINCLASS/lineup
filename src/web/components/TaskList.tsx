import { AlertTriangle, BarChart3, CheckCircle2, CircleDot, Hourglass, MessageCircleQuestion, Plus, ShieldAlert, type LucideIcon } from 'lucide-react';
import { elapsed } from '../format';
import { AgentBadge } from './AgentBadge';
import { costText } from '../statsViewState';
import { sortTasks, stateLabel, taskHref, type TaskRow } from '../taskListState';
import { taskElapsedMs, verifyOf, type TaskState } from '../../shared/task';

const GROUPS: TaskState[] = ['attention', 'waiting', 'working', 'stopped', 'done'];
// 状態は形（アイコン）＋色＋文字で表す。要対応と入力待ちは形も色も分ける
const ICONS: Record<TaskState, LucideIcon> = {
  attention: AlertTriangle, waiting: MessageCircleQuestion, working: CircleDot, stopped: Hourglass, done: CheckCircle2,
};

/** 承認待ちの帯（ホーム・作成画面で共通） */
export function ApprovalBanner({ onReview }: { onReview?: () => void }) {
  return (
    <div className="banner approval" role="status">
      <ShieldAlert aria-hidden="true" />
      <span>設定ファイルの承認待ちです。承認するまで、設定由来の Agent・モデルは選べません。</span>
      {onReview && <button type="button" onClick={onReview}>内容を見て承認</button>}
    </div>
  );
}

/** 変更量（ホームとタスク画面で同じ保存値・同じ表示） */
export function ChangeSummary({ changes }: { changes: { files: number; added: number; deleted: number } }) {
  return (
    <span className="meta">
      変更 {changes.files} ファイル <span className="added">+{changes.added}</span> <span className="deleted">-{changes.deleted}</span>
    </span>
  );
}

function TaskRowView({ t, now }: { t: TaskRow; now: number }) {
  const Icon = ICONS[t.state];
  const v = verifyOf(t) ?? t.verifyResult;
  const cost = t.metrics?.cost;
  return (
    <li>
      <a className={`task-row ${t.state}`} href={taskHref(t.id)}>
        <span className="status">
          <span className={`mark ${t.state}`} data-icon={t.state}><Icon aria-hidden="true" /></span> {stateLabel(t.state, t.status)}
        </span>
        <strong className="task-title">{t.title}</strong>
        <span className="task-kind">{t.kind}</span>
        <span className="task-model"><AgentBadge kind={t.agentKind} /> {t.agentKind} / {t.model}</span>
        <span className="meta">{elapsed(0, taskElapsedMs(t, now))}</span>
        <span className="cost">{cost ? costText(cost) : '—'}</span>
        {t.changes ? <ChangeSummary changes={t.changes} /> : <span className="meta" />}
        {v ? <span className={`verify ${v.ok ? 'ok' : 'ng'}`}>検証 {v.ok ? '成功' : '失敗'}</span> : <span className="verify" />}
        {t.attentionReason && <span className="attention-reason">{t.attentionReason}</span>}
      </a>
    </li>
  );
}

export function TaskList({ tasks, now, pendingApproval = false, onReviewApproval }: { tasks: TaskRow[]; now: number; pendingApproval?: boolean; onReviewApproval?: () => void }) {
  const sorted = sortTasks(tasks);
  return (
    <div className="task-list">
      <div className="task-list-head">
        <h2>タスク</h2>
        <span className="task-list-actions">
          <a className="button" href="/stats"><BarChart3 aria-hidden="true" />モデルの実績</a>
          <a className="primary button" href="/tasks/new"><Plus aria-hidden="true" />New task</a>
        </span>
      </div>
      {pendingApproval && <ApprovalBanner onReview={onReviewApproval} />}
      <div className="task-columns">
        <span>状態</span>
        <span>タスク</span>
        <span>種類</span>
        <span>Agent / モデル</span>
        <span>経過</span>
        <span>費用</span>
        <span>変更</span>
        <span>結果</span>
      </div>
      {tasks.length === 0 ? (
        <div className="empty-guide">
          <p className="empty">タスクがありません。「New task」から題名と指示を決めて始めましょう</p>
        </div>
      ) : (
        GROUPS.map((g) => {
          const rows = sorted.filter((t) => t.state === g);
          return rows.length === 0 ? null : (
            <section key={g} className={`task-group ${g}`} aria-label={stateLabel(g)}>
              <h3>{stateLabel(g)} <span className="count">{rows.length}</span></h3>
              <ul className="task-rows">{rows.map((t) => <TaskRowView key={t.id} t={t} now={now} />)}</ul>
            </section>
          );
        })
      )}
    </div>
  );
}
