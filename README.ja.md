# Lineup

1つのリポジトリの複数ブランチ（git worktree）で、複数の LLM エージェントを並列に動かす社内開発エディタ。

[English](README.md) | 日本語

![ホーム](docs/screenshots/home.png)
![タスク画面](docs/screenshots/task.png)

## クイックスタート
- 必要なもの: Node.js、macOS、Agent CLI（例: Claude Code）
- `git clone <このリポジトリ>` → `npm ci` → `npm run app`（開発は `npm run dev`）

## 使い方（タスク中心）
1. **作成**: ホーム `/` の「New task」→ `/tasks/new` で題名・指示文・種類・種別（LLM）・モデル・元ブランチ・検証コマンド（承認済み設定から選択）を指定して作成する。専用ブランチのWorkspaceが作られ、指定の種別・モデルでエージェントが起動して指示が渡される。同時に動かせる数は設定の `maxConcurrentTasks`（既定 4）まで。超えると理由つきで拒否される
2. **一覧で監視**: ホーム `/` のタスク一覧で、題名・種類・LLM／モデル・状態（作業中・入力待ち・要対応・止まった・完了）・経過時間・変更量・検証結果を見る。要対応が最上位、続いて入力待ち・作業中・止まった・完了の順
3. **要対応に応答**: 行を押して `/tasks/:id` を開き、端末で許可・確認に自分で答える（Workbench は自動で Yes を送らない）。追加の指示は指示欄から送れる。変更ファイルの差分と Monaco での閲覧・少しの修正もこの画面でできる
4. **検証**: 「検証を実行」で、承認済み設定の `verifyCommands` に書かれたコマンドだけをWorkspaceで実行し、結果を一覧と画面に表示する
5. **完了**: 「完了にする」（確認ダイアログ）で commit し元ブランチへ取り込み、状態が「完了」になる。競合などで失敗したら状態は変わらず原因が出る。不要なら「やめる」でエージェントを止め、Workspaceとブランチを破棄する
- API: `POST /api/tasks`・`GET /api/tasks`・`GET /api/tasks/:id`・`POST /api/tasks/:id/message|verify|complete|abort`。MCP: `task_create` `task_list` `task_get` `task_send` `task_verify` `task_complete` `task_abort`
- 設定ファイル（承認対象）: `models`（種別×モデル）、`taskKinds`、`maxConcurrentTasks`、`verifyCommands`、`allowCustomModel`

## 実績・成績画面・推奨
- **実績の記録**: 完了・やめるの時点で、タスクに作業時間、追加の指示の回数、検証結果（合格・不合格・未実行）と実行回数、結果（完了・やめる）、変更ファイル数・追加行・削除行、トークン（入力・出力）と費用を保存する。取れない値は 0 でなく「不明」（null）。実績の無い古いタスクは集計の対象外
- **トークンと費用**: Claude Code の種別だけ、Workspaceに対応する `~/.claude/projects/<Workspaceパスの英数字以外を - にした名前>/*.jsonl` を読み、作成〜完了・やめるの間の `message.usage` を合計する（他の種別は不明）。設定 `models` の項目に `price`（`{ input, output, currency }`、100万トークンあたり）があるときだけ費用を計算する
- **`/stats`**: 種類×（種別・モデル）ごとに件数・完了率・検証合格率・平均作業時間・平均追加指示・平均トークン／費用を表示する。種類で絞り込める。件数が最小件数（既定 3）未満の行には「実績不足」が出る。ホームから入る。モデルが空の行は「CLI の既定」。API は `GET /api/stats/models?kind=`、MCP は `stats_models`
- **推奨**: 作成画面で種類を選ぶと、件数が最小件数以上で、完了率と検証合格率がともに基準（既定 0.8）以上の組み合わせのうち、平均費用が最小のもの（費用が無ければ平均トークン、さらに無ければ平均作業時間）を初期選択にし、根拠（件数・合格率・平均費用）を 1 行で出す。該当が無いときは理由を出して選択は変えない。変更は自由。API は `GET /api/stats/recommend?kind=`、MCP は `stats_recommend`
- **設定項目**（承認対象）: `models[].price`、`stats.minCount`（既定 3）、`stats.minCompletionRate`（既定 0.8）、`stats.minPassRate`（既定 0.8）。`models` が空のときは claude の `opus`・`sonnet`・`haiku` と「CLI の既定モデル」（モデル引数なしで起動）が選べる
- **精度の限界**: 同じWorkspaceで複数のタスクが並行するとトークンが重なって数えられる。Workspaceパスの命名が Claude Code の実際と違うと集計せず不明になる。件数が少ないうちは推奨も目安にとどまる

## ブラウザ版
- 開発: `npm run dev`（http://127.0.0.1:4330/）
- 本番: `npm run build` の後 `npm start`（起動時にトークン付き URL を表示）。`--repo <path>` で対象リポジトリを指定

## トークン（ブラウザ版）
- 初回起動でランダムなトークンを生成し、`~/.config/ai-workbench/token`（保存場所・`workbench.config.json`・`X-Workbench`・`WORKBENCH_*` は旧名の名残りで、互換のため変えない。`WORKBENCH_CONFIG_DIR` で場所を変更可。ファイル権限 600・フォルダ 700）に保存して、次回以降も使い回す。権限が広い・壊れているファイルは使わず作り直す
- `WORKBENCH_TOKEN` を指定するとそれを使う（保存しない）
- 保存したくないときは、設定画面（トークン設定）で「保存しない」にするか、`settings.json` に `"persistToken": false` を書く。保存済みのファイルは消え、起動ごとに新しいトークンになる
- 作り直すとき: `token` ファイルを削除して再起動する（新しいトークン付き URL が表示される）。MCP は同じファイルを読んで認証する

## Mac デスクトップアプリ（Electron）
- 起動（開発中）: `npm run app`
  - アプリ内で src/server を 127.0.0.1 の空き番号（OS が選ぶ。4317・4330 は避ける）で起動し、起動ごとのランダムなトークンを必須にして、ウィンドウで開く
  - 初回はフォルダ選択ダイアログでリポジトリを選ぶ。最後に開いたものを覚えて次回はそれを開く。切り替えは「ファイル > リポジトリを開く…」（Cmd+O）
  - 起動時にログインシェル（`$SHELL -ilc`）から PATH を取るので、claude / gemini / aider / ollama などが見つかる
  - ウィンドウを閉じるとサーバーと、起動した端末・エージェントのプロセスはすべて終わる
- ビルド: `npm run dist:mac`（`release/` に `Lineup.app`。署名なし。社内利用のみ）
  - node-pty は `build/electron-native/` に複製して Electron 向けにビルドし、アプリに同梱する。`node_modules` は書き換えないので `npm test` はそのまま通る
  - アイコンは `assets/icon.svg` が元。直したら `npm run icon` で `assets/icon.png`・`assets/icon.icns` を作り直す（macOS の sips・iconutil と Chrome を使う）
  - 初めて開くときは Finder で右クリック > 開く（署名なしのため）

## 使い方の追加点
- Workspaceの作成: 元ブランチを選び、準備コマンド（複数行）を指定できる。準備コマンドは設定の承認ダイアログで承認されるまで実行されず、失敗してもWorkspaceは残る
- Workspaceの画面: ファイルの新規作成・削除・名前変更、全体検索（ripgrep、無ければ `git grep`。最大 500 件）、Cmd+P のファイル名検索、ペインのリサイズ。ショートカットは画面の「？」で確認する
- 新しい API は `GET /api` と `AGENTS.md` を参照（`/api/repo/branches`、`/api/workspaces/:id/search`、`/files`、`/file/create|rename`、`/setup`、`/api/config-trust`、一括置換 `POST /api/workspaces/:id/replace/preview|apply`：apply は版不一致ファイルを書かず 409 で個別に返す）
- 空・取得失敗の画面には「Workspaceを作成」「再読み込み」とサーバー状態の確認方法を表示する

## エディタ拡張
- 分割エディタ: ワークスペース画面の「分割」で左右 2 ペイン（同一ファイル可）。片方で保存すると他方に内容と版が反映され、未保存の編集があるペインは上書きせず競合表示（409 系）になる。分割は永続化しない
- hunk 単位の stage/unstage: Git／差分画面の各 hunk に Stage／Unstage ボタン。API は `POST /api/workspaces/:id/hunk`（`{path, patch, op: "stage"|"unstage"}`。patch は diff API の 1 ファイル分のヘッダー + hunk 本文。他パス・リポジトリ外・`.git` は拒否、untracked とバイナリは対象外）
- 一括置換: 検索画面に置換語入力とプレビュー。対象をチェックで選び（既定は全選択）「適用」。`POST /api/workspaces/:id/replace/preview|apply`。版不一致のファイルは 409 で書き換えず、結果に明示する

## 指示の渡し方（promptMode）
- 種別ごとの `promptMode`: `arg`（指示を起動引数の配列で渡す。シェル非経由。claude は `claude "<指示>"`、gemini は `gemini -i "<指示>"`）、`ready`（readyPattern の出力を待ってから書き込む。タイムアウト 15 秒で書き込み、警告を出す）、`immediate`（起動直後に書き込む）。対話が終わる形（aider の `--message` 等）は採用せず `ready` にする
- 承認済みの設定ファイルで種別ごとに `promptMode`・`readyPattern` を上書きできる。不正な値は拒否して既定値に戻し、理由を示す
- claude はWorkspaceのフォルダごとに信頼の確認が出る。最初に端末で Yes を選ぶ（確認画面の初期位置は「No, exit」で、Workbench は自動で選ばない）
- gemini は認証が必要。未認証だと認証の選択・ログイン失敗の画面で止まるので、先に端末で認証する
- tests/fixtures/ は実機で録った出力（2026-12-12、claude 2.1.332・gemini 0.28.0）。詳細は tests/fixtures/README.md

## MCP ツール一覧
`list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `get_diff` `send_input` `stop_agent` `read_file` `write_file` `stage_commit` `merge` `wait` `search` `replace_preview` `replace_apply` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `get_config_trust`。引数の検査とエラーは HTTP と共通で、リポジトリ外・.git は拒否される。

## 検証
- `npm run typecheck`
- `npm test`
- e2e: `npm test -- tests/e2e`（実 Chrome が必要。無い環境では skip される）
