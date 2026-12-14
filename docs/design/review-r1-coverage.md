# デザインレビュー第1回 指摘 1〜34 の対応表

`review-r1.md` の指摘ごとに、再現手順（操作と期待）を持つ e2e／単体テストを対応づける。
`tests/audit-items-doc.test.ts` が、全件の掲載と各テストファイルの存在を検査する。

| 指摘 | 内容 | 担当 | テスト（再現手順） |
|---|---|---|---|
| 1 | C・⌘K で入力が浮かない | T3 | `tests/task-new.test.tsx` `tests/audit-keyboard-modal.test.tsx` `tests/e2e/ui-flow.test.ts` |
| 2 | 作業中・未検証でも Merge が押せる | T4 | `tests/task-view.test.tsx` `tests/e2e/tasks.test.ts` |
| 3 | 長いモデル名が隣の列に重なる | T2 | `tests/home-tasks.test.tsx` `tests/e2e/all-screens.test.ts` |
| 4 | 読み込み中に入力欄が消え跳ねる | T2 | `tests/web-foundation.test.tsx` `tests/e2e/final-screens.test.ts` |
| 5 | 「…」を押しても何も起きない | T4 | `tests/task-view.test.tsx` `tests/icon-buttons-a11y.test.tsx` |
| 6 | 指示を複製して書き直すがコピーで終わる | T3 | `tests/task-new.test.tsx` `tests/create-dialog.test.tsx` |
| 7 | Settings の区分が偽のリンク・旧ダイアログ | T6 | `tests/sidebar-nav.test.tsx` `tests/web.test.tsx` `tests/config-trust-dialog.test.tsx` |
| 8 | 本文の 16px 余白と上の帯のずれ | T1 | `tests/web-foundation.test.tsx` `tests/static.test.ts` |
| 9 | Workspaces／Workspace 画面が旧デザイン | T5 | `tests/workspace-view.test.tsx` `tests/monaco-setup.test.tsx` `tests/hunk-stage-ui.test.tsx` |
| 10 | 承認の帯・承認ダイアログ | T6 | `tests/config-trust-dialog.test.tsx` `tests/e2e/needs-attention.test.ts` |
| 11 | タスク画面の Diff が空で数字と食い違う | T4 | `tests/task-view.test.tsx` `tests/notify-diff-tab-ui.test.tsx` |
| 12 | Esc・↑↓・外クリックが効かない | T3 | `tests/audit-keyboard-modal.test.tsx` `tests/pane-resize-shortcuts.test.tsx` |
| 13 | 見本データが状態と矛盾 | T8 | `tests/lineup-demo.test.ts` `tests/e2e/lineup-demo.test.ts` |
| 14 | 1024px・1920px の並び | T2 | `tests/e2e/all-screens.test.ts` `tests/sidebar-nav.test.tsx` |
| 15 | ⌘K の状態表示と文からの開始 | T3 | `tests/audit-keyboard-modal.test.tsx` `tests/web.test.tsx` |
| 16 | フォーカスの輪の二重化 | T3 | `tests/audit-ui.test.tsx` `tests/web-foundation.test.tsx` |
| 17 | 選択の箱が盛り上がったボタンに見える | T3 | `tests/audit-ui.test.tsx` `tests/audit-items-17-18.test.tsx` |
| 18 | 一覧の理由が長文のまま | T2 | `tests/home-tasks.test.tsx` `tests/audit-items-17-18.test.tsx` |
| 19 | Stats の期間・点の重なり・1点の図 | T7 | `tests/stats-view.test.tsx` `tests/stats-aggregate.test.ts` `tests/e2e/stats-recommend.test.ts` |
| 20 | 空・初回に使えない部品が残る | T7 | `tests/empty-states.test.tsx` `tests/audit-items-19-20.test.tsx` |
| 21 | 無効の primary の見た目 | T1 | `tests/icon-button.test.tsx` `tests/web-foundation.test.tsx` |
| 22 | 文言の揺れ・禁止語 | T7 | `tests/docs-terms.test.ts` `tests/audit-english-check.test.tsx` |
| 23 | 確認ダイアログの見出し | T4 | `tests/task-view.test.tsx` `tests/audit-keyboard-modal.test.tsx` |
| 24 | 効かないキーの案内（`/` `?` `G`） | T3 | `tests/pane-resize-shortcuts.test.tsx` `tests/sidebar-nav.test.tsx` |
| 25 | 裏の通信失敗のトースト | T2 | `tests/errors.test.ts` `tests/e2e/toast-integration.test.ts` |
| 26 | 種類の札が全行で枠付き | T2 | `tests/home-tasks.test.tsx` |
| 27 | 説明文の折り返し | T1 | `tests/web-foundation.test.tsx` `tests/static.test.ts` |
| 28 | 初回のコードの札が改行をまたぐ | T7 | `tests/empty-states.test.tsx` |
| 29 | 初回に 5 つの Agent を並べる | T7 | `tests/empty-states.test.tsx` `tests/agent-kinds.test.ts` |
| 30 | Agents の丸の数 | T6 | `tests/sidebar-nav.test.tsx` `tests/audit-items-19-20.test.tsx` |
| 31 | ⌘ と K を別の箱で出す | T3 | `tests/audit-ui.test.tsx` `tests/sidebar-nav.test.tsx` |
| 32 | 経過の値が細かすぎる | T7 | `tests/task-metrics.test.ts` `tests/home-tasks.test.tsx` |
| 33 | 選んだ行と乗った行の地 | T2 | `tests/home-tasks.test.tsx` `tests/web-foundation.test.tsx` |
| 34 | Terminal にホスト名が出る | T8 | `tests/lineup-demo.test.ts` `tests/e2e/lineup-demo.test.ts` |
