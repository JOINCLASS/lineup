# AI Workbench

1つのリポジトリの複数ブランチ（git worktree）で、複数の LLM エージェントを並列に動かす社内開発エディタ。

## ブラウザ版
- 開発: `npm run dev`（http://127.0.0.1:4330/）
- 本番: `npm run build` の後 `npm start`（起動時にトークン付き URL を表示）。`--repo <path>` で対象リポジトリを指定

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

## 検証
- `npm run typecheck`
- `npm test`
