import { Copy } from 'lucide-react';
import { copyText } from '../clipboard';
import { notify } from '../toastState';
import { IconButton } from './IconButton';

/** コマンド 1 行とコピーの IconButton（初回画面のログイン・導入コマンド） */
export function CopyCommand({ command, onCopy }: { command: string; onCopy?: (command: string) => void }) {
  const copy = () => {
    if (onCopy) { onCopy(command); return; }
    void copyText(command).then((ok) => (ok ? notify.success('コピーしました') : notify.error('コピーできませんでした')));
  };
  return (
    <div className="cmd">
      <span className="prompt-mark">$</span>
      <span className="txt">{command}</span>
      <IconButton label="コマンドをコピー" icon={Copy} onClick={copy} />
    </div>
  );
}
