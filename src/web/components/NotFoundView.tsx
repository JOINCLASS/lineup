/** 存在しない作業場の URL に出す案内。ダッシュボードへ1手で戻れる */
export function NotFoundView() {
  return (
    <div className="empty-guide">
      <p className="empty">Workspace が見つかりません</p>
      <a href="/">ダッシュボードへ戻る</a>
    </div>
  );
}
