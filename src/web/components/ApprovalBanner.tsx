import { ShieldCheck } from 'lucide-react';

/** 承認待ちの帯。全画面で同じ形・同じ位置（page-head の直後・1 行・primary sm） */
export function ApprovalBanner({ onReview }: { onReview?: () => void }) {
  return (
    <div className="band approval" role="status">
      <ShieldCheck className="icon-sm" aria-hidden="true" />
      <div className="bt"><span className="main-line"><span className="mono">workbench.config.json</span> が変わりました。承認するまで、変わった Agent・モデル・検証コマンドだけ使えません。ほかは前回承認した設定のままです</span></div>
      {onReview && <div className="acts"><button type="button" className="btn primary sm" onClick={onReview}>内容を見て承認</button></div>}
    </div>
  );
}
