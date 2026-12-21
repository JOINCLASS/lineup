import { ShieldCheck } from 'lucide-react';

/** 承認待ちの帯。全画面で同じ形・同じ位置（page-head の直後・1 行・primary sm） */
export function ApprovalBanner({ onReview, hasPrevious = false }: { onReview?: () => void; hasPrevious?: boolean }) {
  return (
    <div className="band approval" role="status">
      <ShieldCheck className="icon-sm" aria-hidden="true" />
      <div className="bt"><span className="main-line"><span className="mono">workbench.config.json</span> {hasPrevious ? '' : 'はまだ承認されていません。'}{hasPrevious ? 'が変わりました。' : ''}{hasPrevious ?'承認するまで、変わった Agent・モデル・検証コマンドだけ使えません。ほかは前回承認した設定のままです' : '承認するまで、この設定の Agent・モデル・検証コマンドは使えません。組み込みの Agent だけ使えます'}</span></div>
      {onReview && <div className="acts"><button type="button" className="btn primary sm" onClick={onReview}>内容を見て承認</button></div>}
    </div>
  );
}

/** 設定ファイルが読めないときの帯。承認待ちの帯と同じ形 */
export function ConfigUnreadableBanner({ message, onReview }: { message: string; onReview?: () => void }) {
  return (
    <div className="band approval unreadable" role="alert">
      <ShieldCheck className="icon-sm" aria-hidden="true" />
      <div className="bt"><span className="main-line"><span className="mono">workbench.config.json</span>: {message}</span></div>
      {onReview && <div className="acts"><button type="button" className="btn primary sm" onClick={onReview}>内容を見る</button></div>}
    </div>
  );
}
