# review-r11 の指摘の対応表（第5版M の T1〜T5 を含む）

この表は 12 件（r11 分）。`docs/design/review-r5-fixes.md` の 8 件と合わせて 20 件。
列は「指摘番号 → 修正内容 → 検証したテストのファイル」。

| 指摘番号 | 修正内容 | 検証したテストのファイル |
|---|---|---|
| 新しい指摘 7（FR-5） | `POST /api/tasks` で `verifyCommand` を省くと承認済み `verifyCommands[0]` を入れる。`""` 明示は検証なし | tests/api-tasks.test.ts |
| 新しい指摘 7（FR-5） | MCP `task_create` も同じ解決関数を共有する | tests/mcp-route-parity.test.ts |
| 新しい指摘 8（FR-8） | Merge ダイアログの「検証を実行」で検証 API を呼び、結果を反映する | tests/e2e/workspace-merge-verify.test.ts |
| 新しい指摘 8（FR-9） | main の Workspace には Merge の導線を出さない（画面） | tests/e2e/workspace-merge-verify.test.ts |
| 新しい指摘 8（FR-9） | main の Workspace の Merge 非表示（単体） | tests/workspace-view.test.tsx |
| 新しい指摘 8（FR-10） | Merge 後に Workspace の changes 取得を止め 404 を出さない | tests/e2e/workspace-merge-verify.test.ts |
| 新しい指摘 9（FR-3） | `?` のキー表を画面ごとの定義から生成する（ホームに C・/・↵・⌘K） | tests/e2e/keys-per-screen.test.ts |
| 新しい指摘 9（FR-4） | Agent 絞り込みメニューを Esc と外側クリックで閉じる | tests/e2e/keys-per-screen.test.ts |
| 新しい指摘 9（FR-4） | ⌘K・`?` のダイアログを開く前にメニューを閉じる | tests/e2e/keys-per-screen.test.ts |
| 新しい指摘 10（FR-6） | 絶対パスの `command` はそのパス自体の実行可能性で判定する | tests/config-trust.test.ts |
| 新しい指摘 10（FR-7） | 承認ダイアログの最大高を窓に収める（1024×700 で題名が切れない） | tests/e2e/trust-dialog-height.test.ts |
| 新しい指摘 10（FR-7） | 承認ダイアログの本文をスクロールさせる | tests/e2e/trust-dialog-height.test.ts |
