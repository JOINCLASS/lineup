import { BarChart3, Plus } from 'lucide-react';
import { elapsed } from '../format';
import { AgentBadge } from './AgentBadge';
import { sortTasks, stateLabel, taskHref, type TaskRow } from '../taskListState';

export function TaskList({ tasks, now }: { tasks: TaskRow[]; now: number }) {
  return (
    <div className="task-list">
      <div className="task-list-head">
        <h2>タスク</h2>
        <span className="task-list-actions">
          <a className="button" href="/stats"><BarChart3 aria-hidden="true" />モデルの実績</a>
          <a className="primary button" href="/tasks/new"><Plus aria-hidden="true" />New task</a>
        </span>
      </div>
      <div className="task-columns">
        <span>タスク</span>
        <span>Agent / モデル</span>
        <span>状態</span>
      </div>
      {tasks.length === 0 ? (
        <div className="empty-guide">
          <p className="empty">タスクがありません。「New task」から題名と指示を決めて始めましょう</p>
        </div>
      ) : (
        <ul className="task-rows">
          {sortTasks(tasks).map((t) => (
            <li key={t.id}>
              <a className={`task-row ${t.state}`} href={taskHref(t.id)}>
                <strong className="task-title">{t.title}</strong>
                <span className="task-kind">{t.kind}</span>
                <span className="task-model"><AgentBadge kind={t.agentKind} /> {t.agentKind} / {t.model}</span>
                <span className="status">
                  <span className={`mark ${t.state}`}>●</span> {stateLabel(t.state)}
                </span>
                <span className="meta">{elapsed(Date.parse(t.createdAt), t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now)}</span>
                {t.changes && (
                  <span className="meta">
                    変更 {t.changes.files} ファイル <span className="added">+{t.changes.added}</span> <span className="deleted">-{t.changes.deleted}</span>
                  </span>
                )}
                {t.verifyResult && <span className={`verify ${t.verifyResult.ok ? 'ok' : 'ng'}`}>検証 {t.verifyResult.ok ? '成功' : '失敗'}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
