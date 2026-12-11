# AGENTS.md

AI Workbench: 1つのリポジトリの複数ブランチ（git worktree）で複数の LLM エージェントを並列に動かす社内開発エディタ。人間も AI も UI と HTTP API の両方で同じ操作ができる。

## 構成
- `src/server/`（Node.js + Fastify）
  - `main.ts` 起動・引数（`--repo`, `--dev`）・127.0.0.1 bind / `app.ts` アプリ組み立て
  - `git.ts` git 実行（引数配列のみ、シェルを介さない） / `workspaces.ts` worktree の一覧・作成・削除・比較
  - `files.ts` パス制限付きファイル操作 / `config.ts` `workbench.config.json` とエージェント種別
  - `agents.ts` `pty.ts` エージェントの PTY・状態・ログ / `auth.ts` トークン認証
  - `routes/index.ts` ルート定義（`GET /api` の一覧はここから生成される）
- `src/web/`（React + Vite）画面。`main.tsx` が `/`・`/workspaces/:id`・`/compare` を描画。`components/` に木・エディタ・差分・端末（XTerm）・エージェントのタブと起動ダイアログ・比較画面。`api.ts` が API クライアント
- `tests/` vitest。一時ディレクトリに git リポジトリを作って検証する
- `.workbench/`（実行時。ログは `.workbench/logs/<作業場>/`、gitignore 済み）

## API
正は `GET /api`（ルート定義から生成。パス・メソッド・引数・説明）。主なもの:
- `GET /api/repo`、`GET/POST /api/workspaces`、`DELETE /api/workspaces/:id`
- `GET /api/workspaces/:id/tree|changes|diff`、`GET/PUT /api/workspaces/:id/file`
- `GET /api/agent-kinds`、`GET/POST /api/workspaces/:id/agents`、`GET /api/agents`
- `POST /api/agents/:aid/input|stop`、`GET /api/agents/:aid/output`
- `GET /api/compare`、`GET /api/compare/file`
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
- 変更後は両方を全体で実行し、通ることを確かめてから終える

## 安全上の注意
- 127.0.0.1 のみに bind する。0.0.0.0 にしない
- 本番は HTTP・WebSocket ともトークン必須。WebSocket は Origin も確認する
- ファイル API は作業場のルート外を読み書きしない（`..`・絶対パス・シンボリックリンク経由を拒否）。迂回する実装をしない
- git は必ず引数配列で実行する。ブランチ名・パスを文字列連結でシェルに渡さない
- 未コミット変更のある作業場は削除しない。強制削除や commit/push/merge の操作は実装しない
- API キーは環境変数から読むだけ。設定ファイル・ログ・API 応答・画面に出さない
