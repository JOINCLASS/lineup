/** 存在しない作業場の URL に出す案内。ダッシュボードへ1手で戻れる */
export function NotFoundView() {
  return (
    <div className="empty-guide not-found">
      <h2 className="empty-title">Workspace が見つかりません</h2>
      <p className="empty">削除されたか、アドレスが違う可能性があります。ダッシュボードから開き直してください。</p>
      <a className="btn primary" href="/">ダッシュボードへ戻る</a>
    </div>
  );
}
