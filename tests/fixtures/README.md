# tests/fixtures: エージェント出力 fixture

実機で録った出力（`real-*.ansi`）を判定テストの入力にする。

- 録った日付: 2026-12-12
- CLI の版: claude 2.1.332 / gemini 0.28.0
- 置換した項目: 録音に含まれる絶対パス（ホームや作業場のパス）と各種 ID（セッション ID など）は、固定のダミー値に置換済み。認証情報・個人情報は含まない。

| ファイル | 内容 |
| --- | --- |
| real-claude-trust-dialog.ansi | claude の信頼確認の画面（初期位置は「No, exit」） |
| real-claude-arg-idle.ansi | claude を引数で起動し、応答後に入力待ちになるまで（`? for shortcuts` は出ない） |
| real-gemini-auth-failed-and-trust.ansi | gemini の認証失敗と信頼確認の画面 |

## 作り物 fixture（ツール実行の許可確認）
`fake-claude-permission.txt` / `fake-gemini-permission.txt` / `fake-codex-permission.txt` は実機の録音ではなく、各 CLI の公式画面の文言（出典: claude の `Do you want to proceed?`、gemini の `Allow execution of`、codex の `Would you like to run the following command?`）をもとにした作り物。文言の検出確認だけに使い、見た目の再現は保証しない。検出は表示のみで、Yes/許可は自動送信しない。

## 作り物 fixture の削除
以前あった claude-*.txt / gemini-*.txt は公式例から作った物で、実機と違う（claude の `? for shortcuts` など）ため削除した。

判定テストは `tests/agent-fixtures.test.ts`。録り直す場合は同名で置き換え、日付と CLI の版をここに追記すること。

## ollama --version の出力（`real-ollama-version-*.txt`）
`ollama --version` の標準出力（画面確認で見つかった実際の出力の形に合わせて書き起こしたもの。この環境で録音したものではない）。サーバー未起動だと先頭に警告行が付き、版は `client version is 0.x` で出る。`agentDetect.extractVersion` の入力に使う。
- `real-ollama-version-no-server.txt`: サーバー未起動（警告 2 行）
- `real-ollama-version-running.txt`: サーバー起動中（`ollama version is 0.x`）
- `real-ollama-version-warning-only.txt`: 警告だけで版が無い（画面では「不明」）
