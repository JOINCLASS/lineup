import { Component, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { errorMessage } from '../errors';
import { IconButton } from './IconButton';

export function ErrorView({ message, onClose, actionLabel = '閉じる' }: { message: string; onClose?: () => void; actionLabel?: string }) {
  return (
    <div className="toast-stack">
      <div className="toast error" role="alert">
        <span>画面の描画に失敗しました</span>
        <details>
          <summary>詳細を表示</summary>
          <pre>{message}</pre>
        </details>
        {onClose && (
          <button type="button" className="ghost" aria-label={actionLabel} onClick={onClose}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/** 一覧などの取得失敗時に出す案内。再読み込みとサーバー状態の確認方法を示す */
export function LoadErrorGuide({ message, onReload, electron = isElectron() }: { message: string; onReload: () => void; electron?: boolean }) {
  return (
    <div className="conn-band" role="alert">
      <span>サーバーに接続できません</span>
      <details>
        <summary>詳細を表示</summary>
        <pre>{message}</pre>
        {!electron && (
          <ul>
            <li>ターミナルで <code>npm run dev</code>（または <code>npm start</code>）が動いているか確認する</li>
            <li>ブラウザで <code>/api/repo</code> を開き、JSON が返るか確認する</li>
          </ul>
        )}
        <p>失敗が続く場合はアプリを再起動してから再読み込みする</p>
      </details>
      <IconButton label="再読み込み" icon={RefreshCw} onClick={onReload} />
    </div>
  );
}

function isElectron(): boolean {
  return typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
}

export class ErrorBoundary extends Component<{ children?: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('不明なエラー') };
  }
  render() {
    if (this.state.error) {
      return (
        <ErrorView
          message={errorMessage(this.state.error)}
          actionLabel="再読み込み"
          // 同じ子を再描画しても同じ例外に戻るだけなので、ページごと読み直して復旧する
          onClose={() => location.reload()}
        />
      );
    }
    return this.props.children;
  }
}
