import { ShieldAlert } from 'lucide-react';

/** 承認待ちの帯（全画面の上。タスクの帯があるタスク画面と Settings › 設定ファイルでは出さない） */
export function ApprovalBanner({ onReview }: { onReview?: () => void }) {
  return (
    <div className="band approval" role="status">
      <ShieldAlert aria-hidden="true" />
      <div className="bt">
        <span className="main-line">設定ファイルの承認待ちです</span>
        <span className="sub-line">承認するまで、設定由来の Agent・モデルは選べません。</span>
      </div>
      {onReview && (
        <div className="acts">
          <button type="button" className="btn sm" onClick={onReview}>内容を見て承認</button>
        </div>
      )}
    </div>
  );
}
