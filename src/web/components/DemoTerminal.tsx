import type { TaskRow } from '../taskListState';
import { demoOutputText } from '../taskViewState';

/** 見本モード専用の擬似 Terminal 出力。本物の Agent・PTY は使わない */
export function DemoTerminal({ task }: { task: TaskRow }) {
  const out = demoOutputText(task);
  if (!out) return null;
  return <pre className="demo-term" data-demo="terminal">{out}</pre>;
}

/** 見本モード専用の擬似差分 */
export function DemoDiff({ text }: { text: string }) {
  return (
    <pre className="demo-diff" data-demo="diff">
      {text.split('\n').map((l, i) => <span key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : undefined}>{l + '\n'}</span>)}
    </pre>
  );
}
