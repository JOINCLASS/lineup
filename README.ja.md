# Lineup

Lineup は、タスクを中心にした開発エディタです。複数の LLM コーディング Agent を、それぞれ専用の git worktree で並列に動かし、進み具合・費用・品質を一か所で追えます。

[English (README.md)](README.md) | 日本語

![Home: 入力欄1つと、状態ごとに分かれたタスク](docs/screenshots/home.png)
![タスク画面: Diff・Terminal・Merge](docs/screenshots/task.png)

## なぜ作ったか

1つのリポジトリで複数のコーディング Agent を動かすと、すぐに Terminal だらけになります。Lineup はタスクごとに専用のブランチと Workspace を用意し、いま手を貸すべきタスクを示します。かかった時間・費用・検証に通ったかを記録し、その実績から、どの種類の仕事にどの Agent とモデルが合うかを薦めます。必要なら、同じアプリでソースを読み、少し直せます。同じ指示を複数の Agent に投げて比べる道具ではありません。

## クイックスタート

必要なもの: Node.js、macOS（デスクトップアプリの場合）、Claude Code などの Agent CLI を1つ以上。

```sh
git clone <this repository>
cd lineup
npm ci
npm run app      # desktop app (Electron)
```

開発中は `npm run dev` を実行し、http://127.0.0.1:4330/ を開きます（番号は `PORT` で変えられます）。ブラウザ版は `npm run build` の後に `npm start` を実行します。アクセストークン付きの URL が表示されます。対象のリポジトリは `--repo <path>` で選びます。デスクトップアプリでは、左上のリポジトリ名を押すと、最近のリポジトリに切り替えたり、別のリポジトリを開いたりできます。

本物のデータに触れずに画面を試すなら、`LINEUP_DEMO=1 npm run dev` で開発サーバーを起動します。一時フォルダにサンプルのリポジトリとタスクが用意されます。

基本の流れ:

1. **作成**: Home の入力欄（1つだけ）に指示を書き（どこでも C で開けます）、Cmd+Enter で始めます。題名は最初の文から取り、種類は本文から推測します。入力欄の下のチップで、種類・Agent とモデル（推奨に印が付きます）・元のブランチを変えられます。専用ブランチの Workspace が作られ、Agent が起動します。
2. **見守る**: Home はタスクを状態ごとに分けます（要対応・競合・入力待ち・作業中・停止・完了・Discard 済み）。タスクごとに Diff の量・検証結果・経過時間・費用が出ます。左の欄には、同時実行上限に対する実行中の数と、今日の費用が出ます。
3. **応える**: タスクを開き、Agent の確認には Terminal で自分で答えます（Lineup が自動で Yes を送ることはありません）。Diff を見ます。Agent への追加の指示も同じ Terminal に直接入力します（別の入力欄はありません）。タスク画面は読んで判断する画面で、直す操作は「Workspace で直す」から行います。止まった Agent は、タスクのモデルで新しいセッションとして起動し直せます。
4. **検証**: 承認済みの `verifyCommands` を Workspace で実行します。実行後にコードが変わると、結果は「古い」になります。
5. **Merge か Discard**: Merge は Commit して元のブランチに取り込みます。検証が不合格・未実行・古いときは、ダイアログで明示的に了承を求めます。Discard は Agent を止め、worktree とブランチを消します。Commit していない変更があるときは、明示的な確認が要ります。

元のブランチが先に進んで Merge が競合したときは、タスクに競合したファイルが出ます。Agent に直してもらうか、Workspace を開いて元のブランチを取り込み、エディタで自分で直します。直したら merge を Commit し、もう一度 Merge します。

## Workspace

タスク画面は読むだけです（状態・Terminal・読み取り専用の Diff・検証・Merge・Discard）。直すのは Workspace で、Agent の仕事を手直しするための小さなエディタです。ファイルツリー、分割表示できるエディタのタブ（Cmd+\\）、ファイル名で開く（Cmd+P）、プレビュー付きのファイル横断の検索・置換（Cmd+Shift+F）、Markdown のプレビュー（Cmd+Shift+V）、画像のプレビュー、複数の Terminal（Cmd+J）があります。右の欄には Stage 済み・未 Stage・元のブランチとの差の変更が並びます。ファイル単位・hunk 単位の Stage、複数行の Commit メッセージ（Cmd+Enter）、Merge、Push / PR（`gh` を使います。どちらも確認があります）ができます。開いた後にディスク上で変わったファイルは、保存で上書きしません。

キー: J/K で移動、Enter で開く、C で指示を書く、/ で絞り込み、Cmd+K でコマンドパレット、G の後に T / S / W で Tasks・Stats・Workspaces、Cmd+, で Settings、? で一覧。

## Agent とモデル

組み込みの Agent: Claude Code、Codex CLI、Gemini CLI、Aider、Ollama（Ollama はモデルの指定が必要）。Settings › Agents では、どの CLI が入っているかが分かり、ログインシェルから探し直したり、モデルを足したりできます。モデルを空にすると CLI の既定を使います。自作の Agent やタスクの設定は、リポジトリの `workbench.config.json` に書きます。設定ダイアログで承認するまでは効きません。ダイアログには `verifyCommands`・`models`・`price` が出ます。

```json
{
  "agents": [{ "id": "my-agent", "label": "My Agent", "command": "my-agent", "args": [] }],
  "models": [
    { "agentKind": "claude", "model": "sonnet", "billing": "subscription", "plan": "Max" },
    { "agentKind": "codex", "model": "gpt-5", "price": { "input": 1.25, "output": 10, "cacheRead": 0.125, "currency": "USD" } }
  ],
  "taskKinds": ["bugfix", "feature"],
  "maxConcurrentTasks": 4,
  "verifyCommands": ["npm run typecheck", "npm test"],
  "allowCustomModel": true,
  "stats": { "minCount": 3, "minCompletionRate": 0.8, "minPassRate": 0.8 }
}
```

`price` は 100 万トークンあたりの USD です。`cacheRead` と `cacheWrite` は省略でき、省くと入力の単価の 0.1 倍と 1.25 倍を使います。`billing` は `api`（トークンごとの従量課金）か `subscription`（定額プラン）で、`plan` に名前を付けられます。`price` があって `billing` が無いモデルは `api` として扱います。同時実行上限は Settings › General でも変えられます。

設定が無くても費用は数字で出ます。Claude（opus・sonnet・haiku）、Codex（gpt-5）、Gemini（2.5-pro・2.5-flash）の公表された単価を既定の単価として持ち、「既定の単価」と表示します（Settings で変えられます）。設定に単価があれば必ずそちらを使います。単価が分からないモデルは、数字の代わりに「—」と小さな注記を出します。

## Stats

![Stats: Agent・モデルごとの検証合格率と費用](docs/screenshots/stats.png)

Stats 画面には、種類と Agent・モデルの組ごとに、完了率・検証合格率・作業時間・トークン（入力・出力・キャッシュ読み込み・キャッシュ書き込み）・費用が出ます。検証合格率を費用またはトークンと並べた図もあり、種類ごとに推奨の組を出します。同じ推奨が、入力欄の初期値になります。候補は、費用が分かるものが1つでもあれば費用で、無ければトークンで、それも無ければ作業時間で比べます。費用が分からない候補は、理由を添えて外します。

`subscription` のモデルは費用を空のままにします。主に見るのは、合格1件あたりの重み付きトークン、合格1件あたりの作業時間、利用上限で止まった回数です。単価を設定していれば、API で払った場合の費用を参考として出しますが、費用の合計には足しません。定額の Agent が直近5時間に上限に達していたら、入力欄にそう出ます（タスクは止めません）。

`GET /api/stats/export?from=&to=` は、終わったタスクを NDJSON で返します。指示・題名・コード・パス・ブランチ名・出力は含めません。各記録には作成者（git の `user.name` と `user.email` のハッシュ）、インストール ID、リポジトリ ID が付くので、あとで複数人の記録をまとめられます。項目は [docs/data/stats-export.md](docs/data/stats-export.md) にあります。Lineup 自身がこのデータをどこかへ送ることはありません。

## 安全

- サーバーは `--dev` を含め 127.0.0.1 だけで待ち受けます。Host・Origin・`X-Workbench` ヘッダーとアクセストークンを確かめます。
- リポジトリの外のパスと `.git` の下は拒否します。
- 設定ファイルは、承認するまでコマンドを実行しません。
- Lineup が Agent の確認に代わりに答えることはありません。
- トークンは `~/.config/ai-workbench/token` に権限 600 で保存します。保存は Settings で止められます。保存場所・`workbench.config.json`・`X-Workbench` ヘッダー・`WORKBENCH_*` 環境変数は、製品の旧名の名残りです。互換のため残しています。

## API と MCP

`GET /api` で全ルートが分かります。タスクのルート: `POST /api/tasks`、`GET /api/tasks`、`GET /api/tasks/:id`、`PATCH /api/tasks/:id`（題名）、`POST /api/tasks/:id/message|verify|restart|complete|abort|conflict/prepare|conflict/fix`。`complete` は `acknowledgeUnverified` と `mode`（`ff` か `merge`）を、`abort` は `confirmDiscardDirty` を受け付けます。Stats のルート: `GET /api/stats/models?kind=`、`GET /api/stats/recommend?kind=`、`GET /api/stats/export`。Agent の検出: `GET /api/agents/status` と `POST /api/agents/rescan`。

MCP（`npm run mcp`）のツール: `list_workspaces` `create_workspace` `start_agent` `wait_agent` `get_agent_output` `get_diff` `send_input` `stop_agent` `read_file` `write_file` `stage_commit` `merge` `wait` `search` `replace_preview` `replace_apply` `create_file` `delete_file` `rename_file` `folder_info` `delete_folder` `get_config_trust` `agents_status` `agents_rescan` `task_create` `task_list` `task_get` `task_send` `task_verify` `task_complete` `task_abort` `stats_models` `stats_recommend`。引数は HTTP API と同じ方法で検査します。

## 開発

- `npm run typecheck`
- `npm test`（e2e テストは Chrome が必要。無ければ skip します）
- `npm run screenshots` は、サンプルのデータで `docs/screenshots` のスクリーンショットを撮り直します（Chrome が必要）
- `npm run dist:mac` は `release/Lineup.app` をビルドします（署名なし）
- `npm run icon` は `assets/icon.svg` からアイコンのファイルを作り直します

画面は、既定では Mac の明るい／暗いの設定に合わせます。Settings › General で Light か Dark に固定できます。

## ライセンス

MIT。[LICENSE](LICENSE) を参照してください。
