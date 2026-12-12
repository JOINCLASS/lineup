# tests/fixtures: エージェント出力 fixture

claude・gemini の fixture（claude-*.txt / gemini-*.txt）は **公式例から作成** した物で、実機で録った出力ではない。

- 作成日: 2026-12-12
- 録れなかった理由: この fixture を作った無人実行環境では、claude・gemini の起動が実行権限の承認を要し、承認できなかった。さらに起動には認証（ログイン）とネットワークが必要になる。
- 元にした表示: Claude Code の入力欄と `? for shortcuts` のフッター、処理中の `esc to interrupt`。Gemini CLI の `Type your message or @path/to/file` の入力欄、処理中の `esc to cancel`。
- 認証情報・個人情報は含まない。
- 実機で録り直す場合は、同名のファイルを置き換え、録った日付と CLI の版をここに追記すること。

| ファイル | 内容 |
| --- | --- |
| claude-ready.txt / gemini-ready.txt | 起動直後（準備完了） |
| claude-idle.txt / gemini-idle.txt | 応答後の入力待ち |
| claude-busy.txt / gemini-busy.txt | 処理中（idle に一致してはならない） |

判定テストは `tests/agent-fixtures.test.ts`。
