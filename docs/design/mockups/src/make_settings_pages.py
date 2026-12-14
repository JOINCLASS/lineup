"""Settings の区分（一般・タスク・設定ファイル・キー）の見本を作る。Agents は agents.html（手書き）。
使い方: python3 make_settings_pages.py && python3 build.py
"""
from pathlib import Path

SRC = Path(__file__).parent
SECTIONS = [("general", "一般"), ("agents", "Agents"), ("tasks", "タスク"), ("config", "設定ファイル"), ("keys", "キー")]


def subnav(cur, approval=False):
    items = []
    for key, label in SECTIONS:
        href = "agents.html" if key == "agents" else f"settings-{key}.html"
        on = ' aria-current="page"' if key == cur else ""
        pill = ""
        if key == "agents":
            pill = '<span class="count-pill attn num" title="ログインが必要・不明の Agent">2</span>'
        if key == "config" and approval:
            pill = '<span class="count-pill acc num" title="承認待ち">1</span>'
        items.append(f'<a class="nav-item" href="{href}"{on}>{label}{pill}</a>')
    return "\n        ".join(items)


def page(key, label, body, approval=False, actions=""):
    side = "nav=settings;task=" + (";approval=1" if approval else "")
    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>Settings › {label} — Lineup（モックアップ）</title>
<link rel="stylesheet" href="src/workbench.css">
</head>
<body>
<!--ICONS-->
<div class="app">
<!--SIDEBAR:{side}-->
<main class="main">
  <header class="page-head">
    <nav class="crumb" aria-label="現在地"><a href="settings-general.html">Settings</a>{{{{icon:chevron-right:icon-sm}}}}<span class="here">{label}</span></nav>
    <div class="head-actions">{actions}</div>
  </header>
  <div class="page-body">
    <div class="settings">
      <nav class="subnav" aria-label="設定の区分">
        {subnav(key, approval)}
      </nav>
      <div class="settings-body">
{body}
      </div>
    </div>
  </div>
</main>
</div>
</body>
</html>
"""


def row(t, d, ctl):
    return f"""          <div class="set-row"><div><div class="t">{t}</div><div class="d">{d}</div></div><div class="ctl">{ctl}</div></div>"""


GENERAL = f"""        <section class="set-section" aria-labelledby="g1">
          <h2 class="set-h" id="g1">Agent の実行</h2>
          <div class="set-list">
{row("同時に動かす Agent の上限", "要対応・競合・入力待ち・作業中のタスクを数えます。上限に達すると、タスクを終えるか Discard するまで New task を始められません。",
     '<span class="muted">いま <span class="num">5</span> が実行中</span><div class="stepper" role="group" aria-label="同時に動かす Agent の上限"><button aria-label="1 減らす">{{icon:minus:icon-sm}}</button><span class="v num" aria-live="polite">6</span><button aria-label="1 増やす">{{icon:plus:icon-sm}}</button></div>')}
{row("Base branch の初期値", "New task で最初に選ばれるブランチ。「今のブランチ」でも、今のブランチがタスクのブランチ（<span class='mono'>task/…</span>）なら既定のブランチを使います。",
     '<button class="select sm" aria-haspopup="listbox" style="min-width:180px"><span class="val">今のブランチ</span>{{icon:chevron-down:icon-sm chev}}</button>')}
          </div>
        </section>
        <section class="set-section" aria-labelledby="g2">
          <h2 class="set-h" id="g2">この Mac</h2>
          <div class="set-list">
{row("画面の接続の鍵を保存する", "保存すると、アプリを開き直しても同じ鍵で画面がつながります。保存しないと、起動のたびに新しい鍵を作ります。保存先は Lineup の設定フォルダで、自分だけが読めます。",
     '<button class="switch" role="switch" aria-checked="true" aria-label="画面の接続の鍵を保存する"></button>')}
          </div>
        </section>
        <div class="note-line">{{{{icon:info:icon-sm}}}}この区分の設定はこの Mac だけに保存し、リポジトリの <span class="mono">workbench.config.json</span> には書きません。変えるとすぐに使われます。</div>"""

KINDS = [
    ("不具合修正", "直して・直す・修正・バグ・落ちる・エラー・失敗する・fix", 27),
    ("機能追加", "追加・足して・作って・できるように・対応する（ほかに当たらないとき）", 15),
    ("リファクタ", "まとめる・整理・リファクタ・分ける・重複・refactor", 9),
    ("テスト追加", "テスト・test・再現する", 7),
    ("ドキュメント", "README・ドキュメント・手順・説明を書く・docs", 6),
    ("調査", "調べて・原因・なぜ・確かめて・調査", 2),
]
kind_rows = "\n".join(
    f"""              <tr{' class="on"' if i == 0 else ''}><td class="ord"><span class="ord-btns"><button class="btn ghost icon-only sm" aria-label="上へ" {'disabled' if i == 0 else ''}>{{{{icon:arrow-up:icon-sm}}}}</button><button class="btn ghost icon-only sm" aria-label="下へ" {'disabled' if i == len(KINDS) - 1 else ''}>{{{{icon:arrow-down:icon-sm}}}}</button></span></td>
                <td>{k}</td><td class="words">{w}</td><td class="r num">{n} 件</td><td class="r"><button class="btn ghost icon-only sm" aria-label="{k} を直す" title="直す">{{{{icon:pencil:icon-sm}}}}</button></td></tr>"""
    for i, (k, w, n) in enumerate(KINDS))

TASKS = f"""        <section class="set-section" aria-labelledby="t1">
          <h2 class="set-h" id="t1">種類<span class="sub">指示の言葉から推定します。Stats の推奨も種類ごとに決めます</span><span class="right"><button class="btn ghost sm">{{{{icon:plus:icon-sm}}}}種類を足す</button></span></h2>
          <div class="tbl-wrap">
            <table class="table kind-table">
              <thead><tr><th></th><th>種類</th><th>推定の言葉（どれかが指示にあれば）</th><th class="r">実績</th><th></th></tr></thead>
              <tbody>
{kind_rows}
              </tbody>
            </table>
          </div>
          <p class="help" style="margin:0">上から順に当てはめます。どれにも当たらなければ、前回の種類を選びます。</p>
        </section>
        <section class="set-section" aria-labelledby="t2">
          <h2 class="set-h" id="t2">推奨の決め方<span class="sub">New task の初期値と Stats で同じ決め方を使います</span></h2>
          <div class="set-list">
{row("件数", "この件数に満たない組み合わせは「実績不足」とし、推奨にしません。", '<div class="stepper" role="group" aria-label="件数"><button aria-label="1 減らす">{{icon:minus:icon-sm}}</button><span class="v num">3<small>件</small></span><button aria-label="1 増やす">{{icon:plus:icon-sm}}</button></div>')}
{row("完了率", "完了したタスクの割合（Discard した分は完了に数えません）。", '<div class="stepper" role="group" aria-label="完了率"><button aria-label="5% 減らす">{{icon:minus:icon-sm}}</button><span class="v num">80<small>%</small></span><button aria-label="5% 増やす">{{icon:plus:icon-sm}}</button></div>')}
{row("検証合格率", "検証を実行したタスクのうち、合格した割合。", '<div class="stepper" role="group" aria-label="検証合格率"><button aria-label="5% 減らす">{{icon:minus:icon-sm}}</button><span class="v num">80<small>%</small></span><button aria-label="5% 増やす">{{icon:plus:icon-sm}}</button></div>')}
          </div>
          <p class="help" style="margin:0">3つを満たす組み合わせのうち、1件あたりの平均費用がいちばん低いものを推奨にします。費用が取れない組み合わせは候補から外します。</p>
        </section>
        <section class="set-section" aria-labelledby="t3">
          <h2 class="set-h" id="t3">Merge</h2>
          <div class="set-list">
            <div class="set-row block"><div><div class="t">Merge の方式</div><div class="d">タスク画面と Workspace の画面の Merge で使います。</div></div>
              <div><div class="radio-list" role="radiogroup" aria-label="Merge の方式">
                <span class="radio" role="radio" aria-checked="true"><i></i><span>早送りできるときは早送り<span class="d">main に新しいコミットが無ければ、履歴を1本のまま進めます</span></span></span>
                <span class="radio" role="radio" aria-checked="false"><i></i><span>いつも Merge のコミットを作る<span class="d">タスクごとに1つのコミットで main に入ります</span></span></span>
              </div></div></div>
{row("Merge したら Workspace を削除する", "ブランチは残します。Merge した変更はタスク画面の Diff で見られます。", '<button class="switch" role="switch" aria-checked="true" aria-label="Merge したら Workspace を削除する"></button>')}
          </div>
        </section>"""


def change(val, why="", mk="", same=False):
    color = {"+" : ' class="mk add"', "−": ' class="mk del"'}.get(mk, ' class="mk"')
    cls = "change same" if same else "change"
    w = f'<span class="why">{why}</span>' if why else ""
    return f'<div class="{cls}"><span{color}>{mk}</span><span>{val}</span>{w}</div>'


CONFIG = f"""        <section class="set-list" aria-label="承認の状態">
          <div class="trust-head pending">{{{{icon:shield-check}}}}
            <div class="bt"><b>承認待ち · 変更 3 件</b><span><span class="mono">workbench.config.json</span> が <span class="rel-time" title="2026年12月14日 14:08">12分前</span> に変わりました。承認するまで、増えた検証コマンドとモデルは使えません。</span></div>
            <a class="btn primary" href="approve.html">{{{{icon:shield-check:icon-sm}}}}内容を見て承認</a>
          </div>
          <div class="file-path">{{{{icon:file-cog:icon-sm}}}}<span class="mono">sample-app/workbench.config.json</span><span style="margin-left:auto"></span><button class="btn ghost sm">{{{{icon:eye:icon-sm}}}}ファイル全体を見る</button></div>
        </section>
        <section class="set-section" aria-labelledby="c1">
          <h2 class="set-h" id="c1">承認済みの内容<span class="sub">最後に承認: <span class="rel-time" title="2026年12月10日 18:04">12月10日</span></span></h2>
          <div class="set-list">
            <div class="change-list flat">
              <div class="change-group"><span class="k">検証コマンド（Merge の前に実行）</span>{change('npm test', '検証の初期値')}{change('npm run lint')}</div>
              <div class="change-group"><span class="k">Setup command（Workspace を作ったときに実行）</span>{change('npm ci')}</div>
              <div class="change-group"><span class="k">Agent</span>{change('Claude Code · Codex CLI · Gemini CLI · Aider · Ollama', '組み込み')}</div>
              <div class="change-group"><span class="k">モデル</span>{change('Claude Code · opus, sonnet, haiku')}{change('Gemini CLI · gemini-2.5-pro, gemini-2.5-flash')}</div>
            </div>
          </div>
        </section>
        <section class="set-section" aria-labelledby="c2">
          <h2 class="set-h" id="c2">承認の記録</h2>
          <div class="tbl-wrap">
            <table class="table">
              <thead><tr><th>日時</th><th>変わった所</th><th>結果</th></tr></thead>
              <tbody>
                <tr><td><span class="rel-time" title="2026年12月10日 18:04">12月10日 18:04</span></td><td class="secondary">検証コマンド +1 · モデル +2</td><td><span class="status s-done">{{{{icon:circle-check:icon-sm}}}}<span class="lbl">承認</span></span></td></tr>
                <tr><td><span class="rel-time" title="2026年12月8日 09:41">12月8日 09:41</span></td><td class="secondary">Setup command +1</td><td><span class="status s-done">{{{{icon:circle-check:icon-sm}}}}<span class="lbl">承認</span></span></td></tr>
                <tr><td><span class="rel-time" title="2026年12月8日 09:30">12月8日 09:30</span></td><td class="secondary">Agent +1（<span class="mono">my-agent</span>）</td><td><span class="status s-neutral">{{{{icon:circle-slash:icon-sm}}}}<span class="lbl">承認しなかった</span></span></td></tr>
              </tbody>
            </table>
          </div>
        </section>"""


def keys_table(title, rows):
    body = "\n".join(f"                <tr><td>{k}</td><td class=\"secondary\">{v}</td></tr>" for k, v in rows)
    return f"""          <section class="set-section">
            <h2 class="set-h">{title}</h2>
            <div class="tbl-wrap"><table class="table keys-table"><tbody>
{body}
            </tbody></table></div>
          </section>"""


K = lambda *ks: "".join(f'<span class="kbd">{k}</span>' for k in ks)  # noqa: E731  順に押すキー（別々の箱）
C = lambda *ks: '<span class="kbds">' + "".join(f'<span class="kbd">{k}</span>' for k in ks) + "</span>"  # noqa: E731  同時に押すキー（1つの箱）

KEYS = f"""        <div class="settings-intro"><p>キーは変えられません。<span class="kbd">?</span> でどの画面からでもこの一覧を開けます。1文字のキーは、入力欄・Terminal・エディタで文字を打っているときは効きません。</p></div>
        <div class="keys-grid">
          <div style="display:flex;flex-direction:column;gap:var(--space-6)">
{keys_table("全画面", [(K('C'), '指示を書く（ホームは上の入力欄、ほかは浮く入力欄）'), (C('⌘', 'K'), 'コマンド'), (K('G') + K('T'), 'Tasks へ（G の後 1 秒以内）'), (K('G') + K('S'), 'Stats へ'), (K('G') + K('W'), 'Workspaces へ'), (C('⌘', ','), 'Settings'), (K('['), '左の欄を畳む・開く'), (K('?'), 'キーの一覧'), (K('Esc'), '閉じる・入力欄から出る（下書きは残す）')])}
{keys_table("Tasks", [(K('J') + K('K'), '行を移動'), (K('↵'), '開く'), (K('/'), '題名で絞り込む')])}
          </div>
          <div style="display:flex;flex-direction:column;gap:var(--space-6)">
{keys_table("入力欄", [(C('⌘', '↵'), '開始・送信'), (C('⌘', '⇧', '↵'), '開始して、そのタスク画面を開く'), (K('Tab'), '種類 → Agent · モデル → Base branch → 開始'), (K('↑') + K('↓'), '選択の箱の中を移動（↵ で決める）')])}
{keys_table("タスク画面", [(C('⌘', 'J'), 'Terminal（Agent）へ'), (K('F2'), '題名を直す')])}
{keys_table("Workspace", [(C('⌘', 'P'), 'ファイルを開く'), (C('⌘', '⇧', 'F'), '全体を検索'), (C('⌘', 'S'), '保存'), (C('⌘', '\\'), 'エディタを左右に分ける'), (C('⌘', '↵'), 'Commit（メッセージの欄で）')])}
          </div>
        </div>"""

PAGES = {
    "settings-general": page("general", "一般", GENERAL),
    "settings-tasks": page("tasks", "タスク", TASKS),
    "settings-config": page("config", "設定ファイル", CONFIG, approval=True),
    "settings-keys": page("keys", "キー", KEYS),
}
for name, html in PAGES.items():
    (SRC / f"{name}.html").write_text(html)
    print("wrote", name)
