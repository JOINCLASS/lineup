# AI Workbench

1つのリポジトリの複数ブランチ（git worktree）で、複数の LLM エージェントを並列に動かす社内開発エディタ。

## ブラウザ版
- 開発: `npm run dev`（http://127.0.0.1:4330/）
- 本番: `npm run build` の後 `npm start`（起動時にトークン付き URL を表示）。`--repo <path>` で対象リポジトリを指定

## トークン（ブラウザ版）
- 初回起動でランダムなトークンを生成し、`~/.config/ai-workbench/token`（`WORKBENCH_CONFIG_DIR` で場所を変更可。ファイル権限 600・フォルダ 700）に保存して、次回以降も使い回す。権限が広い・壊れているファイルは使わず作り直す
- `WORKBENCH_TOKEN` を指定するとそれを使う（保存しない）
- 保存したくないときは、設定画面（トークン設定）で「保存しない」にするか、`settings.json` に `"persistToken": false` を書く。保存済みのファイルは消え、起動ごとに新しいトークンになる
- 作り直すとき: `token` ファイルを削除して再起動する（新しいトークン付き URL が表示される）。MCP は同じファイルを読んで認証する

## Mac デスクトップアプリ（Electron）
- 起動（開発中）: `npm run app`
  - アプリ内で src/server を 127.0.0.1 の空き番号（OS が選ぶ。4317・4330 は避ける）で起動し、起動ごとのランダムなトークンを必須にして、ウィンドウで開く
  - 初回はフォルダ選択ダイアログでリポジトリを選ぶ。最後に開いたものを覚えて次回はそれを開く。切り替えは「ファイル > リポジトリを開く…」（Cmd+O）
  - 起動時にログインシェル（`$SHELL -ilc`）から PATH を取るので、claude / gemini / aider / ollama などが見つかる
  - ウィンドウを閉じるとサーバーと、起動した端末・エージェントのプロセスはすべて終わる
- ビルド: `npm run dist:mac`（`release/` に `AI Workbench.app`。署名なし。社内利用のみ）
  - node-pty は `build/electron-native/` に複製して Electron 向けにビルドし、アプリに同梱する。`node_modules` は書き換えないので `npm test` はそのまま通る
  - アイコンは `assets/icon.svg` が元。直したら `npm run icon` で `assets/icon.png`・`assets/icon.icns` を作り直す（macOS の sips・iconutil と Chrome を使う）
  - 初めて開くときは Finder で右クリック > 開く（署名なしのため）

## 使い方の追加点
- 作業場の作成: 元ブランチを選び、準備コマンド（複数行）を指定できる。準備コマンドは設定の承認ダイアログで承認されるまで実行されず、失敗しても作業場は残る
- 作業場の画面: ファイルの新規作成・削除・名前変更、全体検索（ripgrep、無ければ `git grep`。最大 500 件）、Cmd+P のファイル名検索、ペインのリサイズ。ショートカットは画面の「？」で確認する
- 新しい API は `GET /api` と `AGENTS.md` を参照（`/api/repo/branches`、`/api/workspaces/:id/search`、`/files`、`/file/create|rename`、`/setup`、`/api/config-trust`、一括置換 `POST /api/workspaces/:id/replace/preview|apply`：apply は版不一致ファイルを書かず 409 で個別に返す）
- 空・取得失敗の画面には「作業場を作成」「再読み込み」とサーバー状態の確認方法を表示する

## 指示の渡し方（promptMode）
- 種別ごとの `promptMode`: `arg`（指示を起動引数の配列で渡す。シェル非経由。claude は `claude "<指示>"`、gemini は `gemini -i "<指示>"`）、`ready`（readyPattern の出力を待ってから書き込む。タイムアウト 15 秒で書き込み、警告を出す）、`immediate`（起動直後に書き込む）。対話が終わる形（aider の `--message` 等）は採用せず `ready` にする
- 承認済みの設定ファイルで種別ごとに `promptMode`・`readyPattern` を上書きできる。不正な値は拒否して既定値に戻し、理由を示す
- tests/fixtures/ の claude・gemini の出力は公式例から作成した物（認証・ネットワークが要り実機で録れなかったため）。詳細は tests/fixtures/README.md

## MCP ツール一覧
`list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `create_run` `get_diff` `send_input` `stop_agent` `get_run` `adopt_run` `read_file` `write_file` `stage_commit` `merge` `wait` `search` `replace_preview` `replace_apply` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `verify_run` `compare_run` `diff_candidates` `get_config_trust`。引数の検査とエラーは HTTP と共通で、リポジトリ外・.git は拒否される。

## 検証
- `npm run typecheck`
- `npm test`
- e2e: `npm test -- tests/e2e`（実 Chrome が必要。無い環境では skip される）
