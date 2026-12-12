export interface DiffHunk {
  /** `@@ -a,b +c,d @@ ...` 行 */
  header: string;
  /** hunk 本文（ヘッダー行を含む） */
  body: string;
  /** diff API にそのまま渡す、ファイルのヘッダー + この hunk のパッチ本文 */
  patch: string;
}

export interface DiffFile {
  path: string;
  /** untracked（新規）・削除・バイナリ。hunk 単位の操作の対象外 */
  disabledReason: string | null;
  hunks: DiffHunk[];
}

/** unified diff を、ファイルごと・hunk ごとに分割する */
export function parseDiff(text: string): DiffFile[] {
  return text
    .split(/^(?=diff --git )/m)
    .filter((s) => s.startsWith('diff --git '))
    .map((section) => {
      const [head, ...rest] = section.split(/^(?=@@ )/m);
      const path = /^\+\+\+ b\/(.+)$/m.exec(head)?.[1] ?? /^diff --git a\/.+ b\/(.+)$/m.exec(head)?.[1] ?? '';
      const disabledReason = /^(GIT binary patch|Binary files )/m.test(head)
        ? 'バイナリは対象外'
        : /^(new|deleted) file mode /m.test(head) || /^--- \/dev\/null$/m.test(head)
          ? 'untracked・新規・削除ファイルは対象外'
          : null;
      const hunks = rest.map((body) => ({ header: body.split('\n', 1)[0], body, patch: head + body }));
      return { path, disabledReason, hunks };
    });
}
