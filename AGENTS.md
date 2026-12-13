# AGENTS.md

AI Workbench: 1つのリポジトリの複数ブランチ（git worktree）で複数の LLM エージェントを並列に動かす社内開発エディタ。人間も AI も UI と HTTP API の両方で同じ操作ができる。

## 構成
- `src/server/`（Node.js + Fastify）
  - `main.ts` 起動・引数（`--repo`, `--dev`）・127.0.0.1 bind / `app.ts` アプリ組み立て
  - `git.ts` git 実行（引数配列のみ、シェルを介さない） / `workspaces.ts` worktree の一覧・作成・削除
  - `files.ts` パス制限付きファイル操作 / `config.ts` `workbench.config.json` とエージェント種別
  - `agents.ts` `pty.ts` エージェントの PTY・状態・ログ / `auth.ts` トークン認証
  - `routes/index.ts` ルート定義（`GET /api` の一覧はここから生成される）
- `src/web/`（React + Vite）画面。`main.tsx` が `/`・`/workspaces/:id` を描画。`components/` に木・エディタ・差分・端末（XTerm）・エージェントのタブと起動ダイアログ。`api.ts` が API クライアント
- `tests/` vitest。一時ディレクトリに git リポジトリを作って検証する
- `.workbench/`（実行時。ログは `.workbench/logs/<Workspace>/`、gitignore 済み）

## タスク（画面の中心）
流れ: 作成 → 一覧で監視 → 要対応に応答 → 検証 → 完了（またはやめる）。
- 画面: `/`（タスク一覧。要対応が最上位）、`/tasks/new`（作成）、`/tasks/:id`（端末・差分・Monaco・追加指示・検証・完了・やめる）
- コード: `src/shared/task.ts`（Task 型・状態対応 `deriveTaskState`）、`src/server/taskStore.ts`（永続化）・`taskManager.ts`（作成・上限・検証・完了・やめる）・`taskConfig.ts`（設定）、`src/mcp/`（ツール）
- API: `POST /api/tasks`（作成。上限超過は拒否）、`GET /api/tasks`（要対応が先の並び順）、`GET /api/tasks/:id`、`POST /api/tasks/:id/message`（追加の指示）、`/verify`（承認済み `verifyCommands` のみ）、`/complete`（commit して元ブランチへ merge。失敗時は状態不変）、`/abort`（エージェント停止・Workspaceとブランチ破棄）
- MCP: `task_create` `task_list` `task_get` `task_send` `task_verify` `task_complete` `task_abort`（`tests/mcp-route-parity.test.ts` で HTTP との対応を検知）
- 設定（承認済みのみ反映）: `models`・`taskKinds`・`maxConcurrentTasks`（既定 4。完了・やめる・止まった以外を数える）・`verifyCommands`・`allowCustomModel`
- e2e: `tests/e2e/tasks.test.ts`（2 タスクを別モデルで作成→一覧→要対応が最上位→完了で取り込み）

## 実績・成績画面・推奨
- **実績の記録**: 完了・やめるの時点で Task の `metrics` に、作業時間、追加の指示の回数、検証結果と実行回数、結果（done・abandoned）、変更ファイル数・追加行・削除行、トークン（入力・出力）と費用を保存する。取れない値は 0 でなく null。`metrics` の無い古い Task も読める（集計の対象外）
- **トークンと費用**: Claude Code の種別だけ `~/.claude/projects/<Workspaceパスの英数字以外を - にした名前>/*.jsonl` を行単位で読み、作成〜完了・やめるの間の `message.usage` を合計する（実パスがそのディレクトリ内のものだけ）。設定 `models[].price`（100万トークンあたり）があるときだけ費用を計算する
- **`/stats`**: 種類×（種別・モデル）の件数・完了率・検証合格率・平均作業時間・平均追加指示・平均トークン／費用。件数が `stats.minCount`（既定 3）未満は「実績不足」。種類で絞り込める。`GET /api/stats/models?kind=`、MCP `stats_models`
- **推奨**: `src/server/statsRecommend.ts` の純粋関数 1 か所。件数が閾値以上で完了率・検証合格率が基準（`stats.minCompletionRate`・`stats.minPassRate`、既定 0.8）以上のうち平均費用が最小（無ければ平均トークン、平均作業時間）。無ければ理由つきで推奨なし。作成画面は種類を選ぶと初期選択にし根拠を 1 行出す。`GET /api/stats/recommend?kind=`、MCP `stats_recommend`
- **設定項目**（承認対象）: `models[].price`、`stats.minCount`・`stats.minCompletionRate`・`stats.minPassRate`。`models` が空なら claude の opus・sonnet・haiku と「CLI の既定モデル」（モデル引数なし）が出る
- **精度の限界**: 同じWorkspaceで並行するタスクはトークンが重なって数えられる。Workspaceパスの命名が実機と違えば不明になる。通貨が混在する組み合わせは費用でなくトークンで比べる

## API
正は `GET /api`（ルート定義から生成。パス・メソッド・引数・説明）。主なもの:
- `GET /api/repo`、`GET/POST /api/workspaces`、`DELETE /api/workspaces/:id`
- `GET /api/workspaces/:id/tree|changes|diff`、`GET/PUT /api/workspaces/:id/file`
- `GET /api/agent-kinds`、`GET/POST /api/workspaces/:id/agents`、`GET /api/agents`
- `POST /api/agents/:aid/input|stop`、`GET /api/agents/:aid/output`
- 待ち合わせ: `GET /api/agents/:aid/wait?until=idle|exited&timeout=秒`（成立で状態、タイムアウトは `timedOut: true`）。変更通知は SSE の `GET /api/events`
- diff: `GET /api/workspaces/:id/diff?base=<ブランチ>`（未コミットを含む。大きい差分は省略を明示）
- stage/commit/merge: `POST /api/workspaces/:id/stage|unstage`（`{files}`）、`.../commit`（`{message}`、空は 400）、`.../merge`（`{mode: "ff"|"merge"}`、衝突は中止して 409 と `conflicts`）
- push/PR: `GET /api/workspaces/:id/capabilities`、`POST .../push`、`POST .../pr`（どちらも `{confirm: true}` が必須）
- ブランチ・作成: `GET /api/repo/branches`（ローカルブランチと現在のブランチ）。`POST /api/workspaces` は任意で `baseBranch`・`setupCommands`（複数行）を受ける
- 準備コマンド: `GET /api/workspaces/:id/setup`（状態・成否・出力）、`POST .../setup/approve`。未承認の内容は実行せず「承認待ち」を返す
- ファイル操作: `POST /api/workspaces/:id/file/create`（既存は 409）、`DELETE .../file?path=`、`POST .../file/rename`（`{from,to}`、同名は 409）。Workspace外・`.git`・シンボリックリンク脱出は拒否
- 検索: `GET /api/workspaces/:id/search?q=&case=`（ripgrep があれば使い、無ければ `git grep`。引数配列で起動、タイムアウトあり、最大 500 件で超過を明示）、`GET /api/workspaces/:id/files`（Cmd+P 用の一覧。`.git` と無視対象を除く）
- hunk 単位: `POST /api/workspaces/:id/hunk`（`{path, patch, op: "stage"|"unstage"}`。`git apply --cached`、unstage は `-R`。リポジトリ単位のミューテックスを通す。画面は Git／差分画面の Stage/Unstage ボタン）
- 一括置換: `POST /api/workspaces/:id/replace/preview`（ファイルは変えず置換前後と版を返す。超過は `truncated`）、`.../replace/apply`（版不一致は 409 で個別に返す部分成功）。画面は検索画面。MCP は `replace_preview` `replace_apply`
- 設定の承認: `GET/POST /api/config-trust`。`workbench.config.json`（準備コマンドを含む）は、現在のハッシュを承認するまで反映・実行しない。UI は同じ承認ダイアログを使う

### curl 例
状態を変える API は `Authorization: Bearer` と `X-Workbench: 1` が必要（Host は 127.0.0.1:<port>）。
```sh
B=http://127.0.0.1:4330
AUTH="Authorization: Bearer $WORKBENCH_TOKEN"
# Workspaceの作成
curl -s -X POST "$B/api/workspaces" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"branch":"feat/x"}'
# 待ち合わせ
curl -s "$B/api/agents/<aid>/wait?until=idle&timeout=60" -H "$AUTH"
# 差分・stage・commit・merge
curl -s "$B/api/workspaces/<wsId>/diff?base=main" -H "$AUTH"
curl -s -X POST "$B/api/workspaces/<wsId>/stage" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"files":["a.txt"]}'
curl -s -X POST "$B/api/workspaces/<wsId>/commit" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"message":"fix a"}'
curl -s -X POST "$B/api/workspaces/<wsId>/merge" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"mode":"ff"}'
# push と PR（confirm:true 必須。remote と gh がある場合のみ）
curl -s -X POST "$B/api/workspaces/<wsId>/push" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"confirm":true}'
curl -s -X POST "$B/api/workspaces/<wsId>/pr" -H "$AUTH" -H 'X-Workbench: 1' -H 'Content-Type: application/json' -d '{"confirm":true,"title":"fix a","body":"説明"}'
```

## MCP サーバー
`npm run mcp`（stdio、`src/mcp/`）。稼働中のサーバーの HTTP API を呼ぶので、認証・Host/Origin の確認はサーバー側に一箇所で保たれる。環境変数 `WORKBENCH_TOKEN`（必須。無いと起動時にエラー）、`WORKBENCH_URL`（既定 http://127.0.0.1:4330）。
ツール: `list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `get_diff`（ほか `send_input` `stop_agent` `read_file` `write_file` `stage_commit` `merge` `wait`）。追加ツール: `search` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `get_config_trust`。HTTP と同じ検査・エラーを共有し、HTTP ルートとの対応は `tests/mcp-route-parity.test.ts` で検知する。protocolVersion は initialize でクライアントの版が対応済みならそれを、無ければ最新を返す。
- WebSocket: `/ws/terminal/:workspaceId`、`/ws/agent/:aid`。送信は `{type:"input",data}` / `{type:"resize",cols,rows}`、受信は出力テキスト

## 起動
- 開発: `npm run dev`（環境変数 `PORT`、既定 4330 → http://127.0.0.1:4330/。`WORKBENCH_TOKEN` が設定されていれば必須）
- 本番: `npm run build` の後 `npm start`。起動時にランダムなトークンを生成し、トークン付き URL を表示する
- `--repo <path>` で対象リポジトリを指定（省略時はカレントディレクトリ）

## デスクトップアプリ（Electron）
- `src/electron/main.ts` がメイン処理（`src/server/start.ts` の `startServer` を 127.0.0.1・OS 選択の番号・起動ごとのランダムトークンで起動し、BrowserWindow で開く。ウィンドウを閉じるとサーバーと PTY を終了）。electron に依存するので tsc の対象外
- テストする部品は electron 非依存で分離: `ports.ts`（空き番号）/ `shellPath.ts`（`$SHELL -ilc` の PATH）/ `lastRepo.ts`（最後に開いたリポジトリ）。テストは `tests/electron-main.test.ts`
- 起動（開発）: `npm run app`
- ビルド: `npm run dist:mac`（`release/` に `AI Workbench.app`、署名なし）
- node-pty の Electron 向けビルドは `scripts/build-electron-pty.mjs` が `build/electron-native/` の複製の中で行う。`node_modules` を Electron 向けに書き換えない（`npm test` が壊れるため）。`electron-rebuild` を `node_modules` に直接かけたり、`npmRebuild` を有効にしたりしない

## 検証
- `npm run typecheck`
- `npm test`（vitest。実 PTY には `cat` / `sh` などの擬似エージェントを使う）
- e2e: `npm test -- tests/e2e`（実 Chrome を playwright-core で操作。トークン付きの実サーバーを起動する。Chrome が無い環境では skip）。通常の `npm test` にも含まれる
- 変更後は両方を全体で実行し、通ることを確かめてから終える

## 安全上の注意
- 127.0.0.1 のみに bind する。0.0.0.0 にしない
- 本番は HTTP・WebSocket ともトークン必須。WebSocket は Origin も確認する
- ファイル API はWorkspaceのルート外を読み書きしない（`..`・絶対パス・シンボリックリンク経由を拒否）。迂回する実装をしない
- git は必ず引数配列で実行する。ブランチ名・パスを文字列連結でシェルに渡さない
- 未コミット変更のあるWorkspaceは削除しない。強制削除は実装しない。push・PR は `confirm: true` と UI の確認ダイアログを必須とし、merge は衝突時に必ず中止する
- API キーは環境変数から読むだけ。設定ファイル・ログ・API 応答・画面に出さない
