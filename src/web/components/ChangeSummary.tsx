/** 変更量（タスク画面の詳細で使う） */
export function ChangeSummary({ changes }: { changes: { files: number; added: number; deleted: number } }) {
  return (
    <span className="meta">
      変更 {changes.files} ファイル <span className="added">+{changes.added}</span> <span className="deleted">-{changes.deleted}</span>
    </span>
  );
}
