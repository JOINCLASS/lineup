import { Component, type ReactNode } from 'react';
import { errorMessage } from '../errors';

export function ErrorView({ message, onClose, actionLabel = '閉じる' }: { message: string; onClose?: () => void; actionLabel?: string }) {
  return (
    <div className="error-banner" role="alert">
      <pre>{message}</pre>
      {onClose && (
        <button type="button" className="error-banner-close" aria-label={actionLabel} onClick={onClose}>
          {actionLabel}
        </button>
      )}
    </div>
  );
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
          message={`画面の描画に失敗しました\n${errorMessage(this.state.error)}`}
          actionLabel="再読み込み"
          // 同じ子を再描画しても同じ例外に戻るだけなので、ページごと読み直して復旧する
          onClose={() => location.reload()}
        />
      );
    }
    return this.props.children;
  }
}
