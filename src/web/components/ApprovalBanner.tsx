import { ShieldAlert } from 'lucide-react';

/** 承認待ちの帯（設定ダイアログ内） */
export function ApprovalBanner({ onReview }: { onReview?: () => void }) {
  return (
    <div className="banner approval" role="status">
      <ShieldAlert aria-hidden="true" />
      <span>設定ファイルの承認待ちです。承認するまで、設定由来の Agent・モデルは選べません。</span>
      {onReview && <button type="button" onClick={onReview}>内容を見て承認</button>}
    </div>
  );
}
