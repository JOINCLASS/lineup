"""タスク画面の4つの状態（作業中・要対応・競合・Discard 済み）を _task.html から作る。
v3: ファイルの変更は git の記号でなく札（変更・新規・削除・改名・競合）。帯のボタンの文字は .bl（狭い窓で隠す）
使い方: python3 make_task_pages.py && python3 build.py
"""
import re
from pathlib import Path

SRC = Path(__file__).parent
TEMPLATE = (SRC / "_task.html").read_text()

KBD_J = '<span class="kbds"><span class="kbd">⌘</span><span class="kbd">J</span></span>'
SEND_HINT = '<span class="composer-meta"><span class="kbds"><span class="kbd">⌘</span><span class="kbd">↵</span></span>送信</span>'


def figure(k, v, s="", live=False):
    tag = '<span class="live-tag">途中</span>' if live else ""
    sub = f'<div class="s">{s}</div>' if s else ""
    return f'          <div class="figure"><div class="k">{k}{tag}</div><div class="v">{v}</div>{sub}</div>'


def details(kind, agent, model, branch, workspace, setup_ok=True, created="18分前", ws_link=True):
    ws = (f'<a href="#" title="Workspace の画面で開く">{{{{icon:folder-open:icon-sm}}}}<span class="mono ell">{workspace}</span></a>'
          if ws_link else f'<span class="mono ell muted">{workspace}</span><span class="muted" style="flex:none">削除済み</span>')
    setup = '{{icon:circle-check:icon-sm s-done}}<span class="mono">npm ci</span>' if setup_ok else '<span class="muted">—</span>'
    return "\n".join([
        f'          <dt>種類</dt><dd><span class="badge">{kind}</span></dd>',
        f'          <dt>Agent</dt><dd>{{{{icon:bot:icon-sm muted}}}}{agent} · {model}</dd>',
        f'          <dt>Base branch</dt><dd>{{{{icon:git-branch:icon-sm muted}}}}<span class="mono">{branch}</span></dd>',
        f'          <dt>Workspace</dt><dd>{ws}</dd>',
        f'          <dt>Setup</dt><dd>{setup}</dd>',
        f'          <dt>作成</dt><dd><span class="rel-time" title="2026年12月13日 14:02">{created}</span></dd>',
    ])


# git の記号（M・A・D・R・??・UU）は画面に出さず、この5つの札にそろえる（Workspace の画面と同じ）
FSTAT = {"M": "変更", "A": "新規", "D": "削除", "R": "改名", "C": "競合"}


def files_section(total, rows, gone=False):
    items = []
    for i, (st, d, f, a, dl) in enumerate(rows):
        on = ' class="on"' if i == 0 and not gone else ""
        dl_html = f'<span class="num del">−{dl}</span>' if dl else '<span class="num muted">−0</span>'
        open_btn = "" if gone else '<span class="open" title="Workspace の画面で開く">{{icon:arrow-up-right:icon-sm}}</span>'
        word = FSTAT[st]
        items.append(f'<li{on}><span class="fstat {st.lower()}" title="{word}">{word}</span><span class="path"><bdi><span>{d}</span><b>{f}</b></bdi></span><span class="num add">+{a}</span>{dl_html}{open_btn}</li>')
    note = '<p class="help" style="margin:var(--space-2) 0 0">Workspace を削除したため、ファイルは開けません</p>' if gone else ""
    return f"""      <section class="sec">
        <h2 class="sec-title">Diff<span class="muted num">{total}</span></h2>
        <ul class="files{' gone' if gone else ''}">
          {''.join(items)}
        </ul>{note}
      </section>"""


def diff_pane(path, add, dele, lines, note=""):
    return f"""      <section class="diff-pane" aria-label="Diff">
        <div class="pane-head">
          {{{{icon:file-code:icon-sm muted}}}}<span class="ttl mono" style="font-size:var(--text-base)">{path}</span>
          <span class="num" style="font-size:var(--text-sm)"><span class="add">+{add}</span> <span class="del">−{dele}</span></span>
          <div class="right">
            <div class="segmented" role="radiogroup" aria-label="表示">
              <button class="chip" aria-pressed="true">Diff</button>
              <button class="chip" aria-pressed="false">File</button>
            </div>
            <button class="btn ghost sm">{{{{icon:folder-open:icon-sm}}}}Workspace で開く</button>
            <button class="btn ghost icon-only" aria-label="パスをコピー">{{{{icon:copy:icon-sm}}}}</button>
          </div>
        </div>{note}
        <div class="code">
{lines}
        </div>
      </section>"""


def term(tab_state, tab_cmd, out, stop=True):
    stop_btn = '<button class="btn ghost sm">{{icon:square:icon-sm}}Agent を停止</button>' if stop else ""
    return f"""      <section class="term" aria-label="Terminal">
        <div class="pane-head">
          <span class="tabbtn on">{{{{icon:terminal:icon-sm}}}}Agent<span class="muted" style="font-weight:400">{tab_cmd}</span>{{{{status:{tab_state}}}}}</span>
          <span class="tabbtn">{{{{icon:terminal:icon-sm}}}}Shell</span>
          <button class="btn ghost icon-only" aria-label="Terminal を追加">{{{{icon:plus:icon-sm}}}}</button>
          <div class="right">{stop_btn}</div>
        </div>
        <div class="term-out"><div>{out}</div></div>
        <form class="composer reply">
          <textarea class="composer-input" rows="1" aria-label="追加の指示" placeholder="Agent に追加の指示を送る"></textarea>
          <div class="composer-bar"><span class="spacer"></span>{SEND_HINT}<button class="btn primary icon-only" aria-label="送信" disabled>{{{{icon:arrow-up:icon-sm}}}}</button></div>
        </form>
      </section>"""


def ln(kind, a, b, code):
    m = {"a": "+", "d": "−", "x": "!"}.get(kind, "")
    cls = f"ln {kind}" if kind else "ln"
    return f'<div class="{cls}"><span class="n">{a}</span><span class="n">{b}</span><span class="m">{m}</span><span>{code}</span></div>'


REDIRECT_DIFF = "\n".join([
    '<div class="ln h"><span class="n"></span><span class="n"></span><span class="m"></span><span>@@ -12,14 +12,26 @@ export function resolveRedirect(req: Request)</span></div>',
    ln("", 12, 12, '<span class="k">export function</span> <span class="f">resolveRedirect</span>(req: Request, session: Session | <span class="k">null</span>) {'),
    ln("", 13, 13, '  <span class="k">const</span> next = req.nextUrl.searchParams.get(<span class="s">\'next\'</span>);'),
    ln("d", 14, "", '  <span class="k">if</span> (session) <span class="k">return</span> next ?? <span class="s">\'/\'</span>;'),
    ln("d", 15, "", '  <span class="k">return null</span>;'),
    ln("a", "", 14, '  <span class="k">if</span> (!session) <span class="k">return null</span>;'),
    ln("a", "", 15, '  <span class="c">// middleware で移動済みなら、ページ側では何もしない</span>'),
    ln("a", "", 16, '  <span class="k">if</span> (req.headers.get(<span class="s">\'x-redirected-by\'</span>) === <span class="s">\'middleware\'</span>) <span class="k">return null</span>;'),
    ln("a", "", 17, '  <span class="k">return</span> <span class="f">safeNext</span>(next) ?? <span class="s">\'/\'</span>;'),
    ln("", 16, 18, '}'),
    ln("", 17, 19, ''),
    ln("a", "", 20, '<span class="c">/** 外部のサイトへの移動を防ぐ。先頭が / で始まる相対パスだけ通す */</span>'),
    ln("a", "", 21, '<span class="k">function</span> <span class="f">safeNext</span>(next: <span class="k">string</span> | <span class="k">null</span>): <span class="k">string</span> | <span class="k">null</span> {'),
    ln("a", "", 22, '  <span class="k">if</span> (!next || !next.startsWith(<span class="s">\'/\'</span>) || next.startsWith(<span class="s">\'//\'</span>)) <span class="k">return null</span>;'),
    ln("a", "", 23, '  <span class="k">return</span> next;'),
    ln("a", "", 24, '}'),
    ln("", 18, 25, ''),
    ln("", 19, 26, '<span class="k">export const</span> LOGIN_PATH = <span class="s">\'/login\'</span>;'),
])

RETRY_DIFF = "\n".join([
    '<div class="ln h"><span class="n"></span><span class="n"></span><span class="m"></span><span>@@ -1,9 +1,24 @@</span></div>',
    ln("a", "", 1, '<span class="k">import</span> { withRetry } <span class="k">from</span> <span class="s">\'./retry\'</span>;'),
    ln("", 1, 2, '<span class="k">import</span> { BASE_URL } <span class="k">from</span> <span class="s">\'./config\'</span>;'),
    ln("", 2, 3, ''),
    ln("d", 3, "", '<span class="k">export async function</span> <span class="f">getJson</span>(path: <span class="k">string</span>) {'),
    ln("d", 4, "", '  <span class="k">for</span> (<span class="k">let</span> i = <span class="s">0</span>; i &lt; <span class="s">3</span>; i++) {'),
    ln("d", 5, "", '    <span class="k">try</span> { <span class="k">return await</span> fetch(BASE_URL + path).then((r) =&gt; r.json()); }'),
    ln("d", 6, "", '    <span class="k">catch</span> { <span class="k">await</span> sleep(<span class="s">200</span> * (i + <span class="s">1</span>)); }'),
    ln("d", 7, "", '  }'),
    ln("d", 8, "", '}'),
    ln("a", "", 4, '<span class="c">/** 失敗したら 200ms・400ms・800ms 待って最大 3 回やり直す（withRetry に集約） */</span>'),
    ln("a", "", 5, '<span class="k">export const</span> <span class="f">getJson</span> = (path: <span class="k">string</span>) =&gt;'),
    ln("a", "", 6, '  <span class="f">withRetry</span>(() =&gt; fetch(BASE_URL + path).then(<span class="f">ensureOk</span>).then((r) =&gt; r.json()));'),
    ln("", 9, 7, ''),
    ln("a", "", 8, '<span class="k">export const</span> <span class="f">postJson</span> = (path: <span class="k">string</span>, body: <span class="k">unknown</span>) =&gt;'),
    ln("a", "", 9, '  <span class="f">withRetry</span>(() =&gt; fetch(BASE_URL + path, { method: <span class="s">\'POST\'</span>, body: JSON.stringify(body) }).then(<span class="f">ensureOk</span>));'),
])

README_DIFF = "\n".join([
    '<div class="ln h"><span class="n"></span><span class="n"></span><span class="m"></span><span>@@ -8,9 +8,12 @@ ## セットアップ</span></div>',
    ln("", 8, 8, '## セットアップ'),
    ln("", 9, 9, ''),
    ln("d", 10, "", '1. Node.js 20 を入れる'),
    ln("a", "", 10, '1. Node.js 22 を入れる（`.nvmrc` に合わせる）'),
    ln("a", "", 11, '2. `corepack enable` で pnpm を使えるようにする'),
    ln("d", 11, "", '2. `npm ci` を実行する'),
    ln("a", "", 12, '3. `pnpm install` を実行する'),
    ln("", 12, 13, ''),
    ln("", 13, 14, '## 開発サーバー'),
])

PAGES = {
    "task-attention": dict(
        KEY="A", TITLE="ログイン後のリダイレクトが二重になる", STATE="attention", STATE_LABEL="要対応",
        HEAD_ACTIONS="""      <button class="btn">{{icon:list-checks:icon-sm}}検証を実行</button>
      <button class="btn danger">{{icon:trash-2:icon-sm}}Discard</button>
      <button class="btn" title="検証が失敗しています。押すと確認が出ます">{{icon:git-merge:icon-sm}}Merge</button>
      <button class="btn ghost icon-only" aria-label="その他">{{icon:ellipsis}}</button>""",
        BAND=f"""  <div class="band attention" role="status">
    {{{{status:attention}}}}
    <div class="bt"><span class="main-line">Agent がコマンド実行の許可を待っています <code>npm run db:reset</code></span></div>
    <div class="acts"><button class="btn">Terminal で答える{KBD_J}</button></div>
  </div>""",
        PROMPT="ログイン済みの状態で /login を開くと、/ への移動が2回起きて履歴が2つ積まれる。1回だけ移動するように直して、再現するテストを追加すること。middleware の判定は変えない。",
        FIGURES="\n".join([
            figure("経過", "18分", "うち待ち 6分"),
            figure("費用", "$0.62", "入力 182k · 出力 21k"),
            figure("変更", '3<small>files</small>', '<span class="add">+42</span> <span class="del">−11</span>'),
            figure("追加の指示", '1<small>回</small>', "最後は 9分前"),
        ]),
        DETAILS=details("不具合修正", "Claude Code", "opus", "main", "task/login-redirect"),
        VERIFY="""      <section class="sec">
        <h2 class="sec-title">検証<span class="status s-stopped">{{icon:circle-x:icon-sm}}失敗</span><span class="rel-time" title="2026年12月13日 14:17">3分前</span>
          <button class="btn ghost sm act">{{icon:refresh-cw:icon-sm}}再実行</button></h2>
        <div class="mono secondary">npm test</div>
        <div class="verify-box"><span class="del">✕</span> redirect.test.ts › 1回だけ移動する
  Expected: 1  Received: 2
Tests: 1 failed, 23 passed</div>
      </section>""",
        FILES=files_section('3 files · <span class="add">+42</span> <span class="del">−11</span>', [
            ("M", "src/auth/", "redirect.ts", 18, 6), ("M", "src/app/login/", "page.tsx", 4, 5), ("A", "tests/auth/", "redirect.test.ts", 20, 0)]),
        WORK='    <div class="work">\n' + diff_pane("src/auth/redirect.ts", 18, 6, REDIRECT_DIFF) + "\n" + term("attention", "claude", """<span class="dim">●</span> Edit src/auth/redirect.ts <span class="dim">(</span><span class="ok">+18</span> <span class="ng">−6</span><span class="dim">)</span>
<span class="dim">●</span> Bash npm test -- auth
  <span class="ng">✕</span> redirect.test.ts › ログイン済みで /login を開くと / に1回だけ移動する
    Expected: 1  Received: 2
<span class="dim">●</span> page.tsx 側でも next を見て移動しているため2回になっています。page 側の処理を外します
<span class="dim">●</span> Edit src/app/login/page.tsx <span class="dim">(</span><span class="ok">+4</span> <span class="ng">−5</span><span class="dim">)</span>
<span class="ask"><span class="hl">Bash command</span>
  npm run db:reset
  <span class="dim">テスト用のデータベースを初期化します</span>
Do you want to proceed?
<span class="hl">❯</span> 1. Yes
  2. No, and tell Claude what to do differently</span>""") + "\n    </div>",
    ),
    "task-working": dict(
        KEY="C", TITLE="API クライアントの再試行処理を1か所にまとめる", STATE="working", STATE_LABEL="作業中",
        HEAD_ACTIONS="""      <button class="btn">{{icon:list-checks:icon-sm}}検証を実行</button>
      <button class="btn danger">{{icon:trash-2:icon-sm}}Discard</button>
      <button class="btn primary" disabled title="Agent が作業中です。終わると押せます">{{icon:git-merge:icon-sm}}Merge</button>
      <button class="btn ghost icon-only" aria-label="その他">{{icon:ellipsis}}</button>""",
        BAND="",
        PROMPT="src/api の getJson・postJson・upload にそれぞれ書かれている再試行のループを、retry.ts の withRetry 1つにまとめる。待ち時間は 200ms から倍にして最大 3 回。呼び出し側の型は変えない。",
        FIGURES="\n".join([
            figure("経過", "6分", ""),
            figure("費用", "$0.27", "入力 96k · 出力 11k", live=True),
            figure("変更", '8<small>files</small>', '<span class="add">+210</span> <span class="del">−174</span>'),
            figure("追加の指示", '0<small>回</small>', ""),
        ]),
        DETAILS=details("リファクタ", "Claude Code", "sonnet", "main", "task/api-retry-once", created="6分前"),
        VERIFY="""      <section class="sec">
        <h2 class="sec-title">検証<span class="status s-neutral">{{icon:circle-dashed:icon-sm}}未実行</span>
          <button class="btn ghost sm act">{{icon:list-checks:icon-sm}}検証を実行</button></h2>
        <div class="mono secondary">npm test</div>
        <p class="help" style="margin:var(--space-1) 0 0">Agent が終わったら検証します。未実行のまま Merge すると確認が出ます</p>
      </section>""",
        FILES=files_section('8 files · <span class="add">+210</span> <span class="del">−174</span>', [
            ("M", "src/api/", "client.ts", 15, 21), ("A", "src/api/", "retry.ts", 48, 0), ("M", "src/api/", "upload.ts", 22, 37),
            ("M", "src/api/", "billing.ts", 18, 29), ("M", "src/api/", "search.ts", 11, 24), ("A", "tests/api/", "retry.test.ts", 72, 0),
            ("M", "src/api/", "index.ts", 4, 2), ("D", "src/api/", "legacyRetry.ts", 20, 61)]),
        WORK='    <div class="work">\n' + diff_pane("src/api/client.ts", 15, 21, RETRY_DIFF) + "\n" + term("working", "claude", """<span class="dim">●</span> Write src/api/retry.ts <span class="dim">(</span><span class="ok">+48</span><span class="dim">)</span>
<span class="dim">●</span> Edit src/api/client.ts <span class="dim">(</span><span class="ok">+15</span> <span class="ng">−21</span><span class="dim">)</span>
<span class="dim">●</span> Edit src/api/upload.ts <span class="dim">(</span><span class="ok">+22</span> <span class="ng">−37</span><span class="dim">)</span>
<span class="dim">●</span> upload は進み具合を返すため、withRetry に onRetry を足して呼び出し側に知らせます
<span class="dim">●</span> Edit src/api/billing.ts <span class="dim">(</span><span class="ok">+18</span> <span class="ng">−29</span><span class="dim">)</span>
<span class="dim">●</span> Bash npx tsc --noEmit
<span class="busy">✻ 型を確かめています… (esc to interrupt)</span>""") + "\n    </div>",
    ),
    "task-conflict": dict(
        KEY="E", TITLE="README の手順を Node 22 に合わせる", STATE="conflict", STATE_LABEL="競合",
        HEAD_ACTIONS="""      <button class="btn">{{icon:list-checks:icon-sm}}検証を実行</button>
      <button class="btn danger">{{icon:trash-2:icon-sm}}Discard</button>
      <button class="btn">{{icon:git-merge:icon-sm}}もう一度 Merge</button>
      <button class="btn ghost icon-only" aria-label="その他">{{icon:ellipsis}}</button>""",
        BAND="""  <div class="band conflict" role="status">
    {{status:conflict}}
    <div class="bt"><span class="main-line">main に Merge できませんでした。<span class="mono">README.md</span> が main の変更と競合しています</span>
      <span class="sub-line">Agent に直させるか、Workspace で直してから、もう一度 Merge します。</span></div>
    <div class="acts"><button class="btn">{{icon:folder-open:icon-sm}}Workspace で直す</button><button class="btn primary">{{icon:bot:icon-sm}}Agent に直させる</button></div>
  </div>""",
        PROMPT="README のセットアップ手順を、.nvmrc の Node 22 と pnpm に合わせて書き直す。コマンドは実際に動くものだけを書く。",
        FIGURES="\n".join([
            figure("経過", "7分", "うち待ち 3分"),
            figure("費用", '<span class="muted">—</span>', "単価が未設定"),
            figure("変更", '2<small>files</small>', '<span class="add">+14</span> <span class="del">−9</span>'),
            figure("追加の指示", '0<small>回</small>', ""),
        ]),
        DETAILS=details("ドキュメント", "Gemini CLI", "gemini-2.5-flash", "main", "task/readme-node22", created="9分前"),
        VERIFY="""      <section class="sec">
        <h2 class="sec-title">検証<span class="status s-done">{{icon:circle-check:icon-sm}}合格</span><span class="rel-time" title="2026年12月13日 14:11">4分前</span>
          <button class="btn ghost sm act">{{icon:refresh-cw:icon-sm}}再実行</button></h2>
        <div class="mono secondary">npm test</div>
        <div class="verify-box">Tests: 24 passed</div>
      </section>""",
        FILES=files_section('2 files · <span class="add">+14</span> <span class="del">−9</span> · 競合 1', [
            ("C", "", "README.md", 3, 2), ("M", "docs/", "setup.md", 11, 7)]),
        WORK='    <div class="work">\n' + diff_pane("README.md", 3, 2, README_DIFF, note="""
        <div class="code-note">{{icon:triangle-alert:icon-sm}}10〜12 行目は main でも変わっています（<span class="mono">a41c9e2</span> 「Node 20.18 に固定」）</div>""") + "\n" + term("waiting", "gemini", """<span class="dim">●</span> ReadFile .nvmrc
<span class="dim">●</span> Edit README.md <span class="dim">(</span><span class="ok">+3</span> <span class="ng">−2</span><span class="dim">)</span>
<span class="dim">●</span> Edit docs/setup.md <span class="dim">(</span><span class="ok">+11</span> <span class="ng">−7</span><span class="dim">)</span>
<span class="dim">●</span> README と docs/setup.md を Node 22・pnpm の手順に直しました
<span class="dim">></span> Type your message or @path/to/file""", stop=True) + "\n    </div>",
    ),
    "task-discarded": dict(
        KEY="", TITLE="キャッシュの無効化漏れを直す", STATE="discarded", STATE_LABEL="Discard 済み",
        HEAD_ACTIONS="""      <button class="btn ghost icon-only" aria-label="その他">{{icon:ellipsis}}</button>""",
        BAND="""  <div class="band discarded" role="status">
    {{status:discarded}}
    <div class="bt"><span class="main-line">このタスクは <span class="rel-time" title="2026年12月13日 12:20">2時間前</span> に Discard しました。Workspace とブランチは削除済みです</span></div>
    <div class="acts"><button class="btn">{{icon:copy:icon-sm}}指示を複製して書き直す</button></div>
  </div>""",
        PROMPT="商品を更新したときに、一覧のキャッシュだけ消えて詳細のキャッシュが残る。更新・削除のどちらでも、関係するキャッシュの鍵をすべて消すように直す。",
        FIGURES="\n".join([
            figure("経過", "23分", "うち待ち 4分"),
            figure("費用", "$0.41", "入力 133k · 出力 15k"),
            figure("変更", '2<small>files</small>', '<span class="add">+31</span> <span class="del">−4</span>'),
            figure("追加の指示", '2<small>回</small>', ""),
        ]),
        DETAILS=details("不具合修正", "Claude Code", "haiku", "main", "task/cache-invalidation", created="3時間前", ws_link=False),
        VERIFY="""      <section class="sec">
        <h2 class="sec-title">検証<span class="status s-stopped">{{icon:circle-x:icon-sm}}失敗</span><span class="rel-time" title="2026年12月13日 12:14">2時間前</span></h2>
        <div class="mono secondary">npm test</div>
        <div class="verify-box"><span class="del">✕</span> cache.test.ts › 詳細の鍵も消す
Tests: 1 failed, 23 passed</div>
      </section>""",
        FILES=files_section('2 files · <span class="add">+31</span> <span class="del">−4</span>', [
            ("M", "src/cache/", "invalidate.ts", 22, 4), ("A", "tests/cache/", "invalidate.test.ts", 9, 0)], gone=True),
        WORK="""    <div class="work" style="grid-template-rows: minmax(0, 1fr)">
      <div class="pane-empty">
        <div class="empty">
          <h3>Diff と Terminal はありません</h3>
          <p>Discard で Workspace <span class="mono">task/cache-invalidation</span> を削除しました。左の数字と検証の結果は Stats の実績に残ります。</p>
          <p>同じ指示を別の Agent · モデルで試すときは「指示を複製して書き直す」を押します。入力欄に指示が入り、種類も同じものが選ばれます。</p>
        </div>
      </div>
    </div>""",
    ),
}

def short_labels(head):
    """帯のボタンの文字を .bl に入れる（窓 1200px 未満では印だけにして title に文字）"""
    return re.sub(r'(\{\{icon:[\w-]+:icon-sm\}\})([^<{]+)</button>', r'\1<span class="bl">\2</span></button>', head)


for name, parts in PAGES.items():
    parts["HEAD_ACTIONS"] = short_labels(parts["HEAD_ACTIONS"])
    html = TEMPLATE
    for k, v in parts.items():
        html = html.replace(f"%%{k}%%", v)
    (SRC / f"{name}.html").write_text(html)
    print("wrote", name)
