"""モックアップの組み立て: src/*.html の <!--ICONS--> と <!--SIDEBAR:...--> を差し込み、mockups/ に書き出す。

使い方: python3 build.py（描画は render.mjs）
SIDEBAR の書き方: <!--SIDEBAR:nav=tasks;task=A;approval=1;empty=1-->
  nav は tasks/stats/workspaces/settings/none、task は開いているタスクの記号、
  approval=1 で設定の承認待ちの行を出す、empty=1 で動いているタスク 0 件（初回）、
  conn=1 で裏の通信が切れた1行、agents=n で Settings に「設定が要る Agent」の数、loading=1 で件数を骨組みに
v3: 文字は .nl に入れる（窓 1200px 未満で左の欄を印だけにするとき隠す）
"""
import re
from pathlib import Path

SRC = Path(__file__).parent
OUT = SRC.parent
ICONS = (SRC / "icons.svg").read_text()
# 「作業中」の印は lucide に無いため自作（円＋半分の塗り。点滅させない）
ICONS = ICONS.replace(
    "</svg>",
    '<symbol id="s-working" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/>'
    '<path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill="currentColor"/></symbol>\n</svg>',
)

STATUS_ICON = {
    "working": "s-working",
    "waiting": "i-circle-pause",
    "attention": "i-circle-alert",
    "stopped": "i-circle-stop",
    "done": "i-circle-check",
    "conflict": "i-triangle-alert",
    "discarded": "i-circle-slash",
}


def icon(name, cls="icon"):
    return f'<svg class="{cls}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def status_icon(state):
    return f'<svg class="icon-sm s-{state}" aria-hidden="true"><use href="#{STATUS_ICON[state]}"/></svg>'


# サイドバーの「動いている Agent」（実行上限 6 なので最大 6 行）
LIVE = [
    ("attention", "A", "ログイン後のリダイレクトが二重になる"),
    ("conflict", "E", "README の手順を Node 22 に合わせる"),
    ("waiting", "B", "請求書 PDF の日付書式を統一する"),
    ("working", "C", "API クライアントの再試行処理を1か所にまとめる"),
    ("working", "D", "検索 API の単体テストを追加"),
]


def sidebar(nav, task, approval=False, empty=False, conn=False, agents=0, loading=False):
    def cur(on):
        return ' aria-current="page"' if on else ""

    def item(state, key, title):
        return f'<a class="side-task" href="task.html"{cur(task == key)} title="{title}">{status_icon(state)}<span class="t">{title}</span></a>'

    live = [] if empty else LIVE
    need_list = [t for t in live if t[0] in ("attention", "conflict", "waiting")]
    work_list = [t for t in live if t[0] == "working"]
    needs = "".join(item(*t) for t in need_list)
    working = "".join(item(*t) for t in work_list)
    slots = "".join('<i class="on"></i>' if i < len(live) else "<i></i>" for i in range(6))
    groups = ""
    if need_list:
        groups += f"""<div class="side-group">
      <div class="side-group-title"><span>要対応</span><span class="count-pill attn num">{len(need_list)}</span></div>
      {needs}
    </div>"""
    if work_list:
        groups += f"""<div class="side-group">
      <div class="side-group-title"><span>作業中</span><span class="count-pill num">{len(work_list)}</span></div>
      {working}
    </div>"""
    alert = f'<a class="side-alert" href="approve.html" title="設定の承認待ち">{icon("shield-check", "icon-sm")}<span class="nl">設定の承認待ち</span><span class="kbd" style="margin-left:auto">1</span></a>' if approval else ""
    today = "" if empty or loading else '<span class="num muted cap-today">今日 $2.30</span>'
    counts = ("", "") if empty else ('<span class="count num">12</span>', '<span class="count num">7</span>')
    if loading:
        counts = ('<span class="count"><i class="skeleton" style="width:14px"></i></span>',) * 2
    conn_line = f'<div class="conn-line" role="status" title="接続が切れました · 再接続中">{icon("wifi-off", "icon-sm")}<span class="nl">接続が切れました · 再接続中</span></div>' if conn else ""
    pill = f'<span class="count-pill attn num" title="設定が要る Agent {agents}">{agents}</span>' if agents else ""
    return f"""<aside class="sidebar" aria-label="サイドバー">
  <div class="titlebar"><div class="traffic"><i></i><i></i><i></i></div>
    <div class="repo-switch"><span class="repo-mark">S</span><span>sample-app</span>{icon("chevron-down", "icon-sm muted")}</div>
    <button class="btn ghost icon-only" style="margin-left:auto" title="コマンド ⌘K" aria-label="コマンド">{icon("search")}</button>
  </div>
  <div class="side-body">
    <a class="btn primary md block new-task" href="new-task.html" title="New task  C">{icon("plus")}<span class="nl">New task</span><span class="kbd">C</span></a>
    <a class="nav-item" href="home.html" title="Tasks"{cur(nav == "tasks")}>{icon("list-todo")}<span class="nl">Tasks</span>{counts[0]}</a>
    <a class="nav-item" href="stats.html" title="Stats"{cur(nav == "stats")}>{icon("chart-column")}<span class="nl">Stats</span></a>
    <a class="nav-item" href="workspaces.html" title="Workspaces"{cur(nav == "workspaces")}>{icon("folder-git-2")}<span class="nl">Workspaces</span>{counts[1]}</a>
    {groups}
  </div>
  <div class="side-foot">
    {alert}{conn_line}
    <div title="Agent {len(live)} / 6 実行中">
      <div class="capacity"><span><span class="cap-l">Agent </span>{'<i class="skeleton" style="width:28px;display:inline-block"></i>' if loading else f'<span class="num">{len(live)} / 6</span>'}<span class="cap-l"> 実行中</span></span>{today}</div>
      <div class="capacity-bar" style="--slots:6">{slots}</div>
    </div>
    <div class="side-foot-row">
      <a class="nav-item" href="settings-general.html" title="Settings  ⌘," style="flex:1"{cur(nav == "settings")}>{icon("settings")}<span class="nl">Settings</span>{pill}</a>
      <button class="btn ghost icon-only sm kbd-help" aria-label="キーの一覧" title="キーの一覧  ?"><span class="kbd">?</span></button>
    </div>
  </div>
</aside>"""


def render(path):
    html = path.read_text()
    html = html.replace("<!--ICONS-->", ICONS)

    def side(m):
        opts = dict(kv.split("=") for kv in m.group(1).split(";"))
        return sidebar(opts.get("nav", "none"), opts.get("task", ""), opts.get("approval") == "1", opts.get("empty") == "1",
                       opts.get("conn") == "1", int(opts.get("agents", "0")), opts.get("loading") == "1")

    html = re.sub(r"<!--SIDEBAR:([^>]*)-->", side, html)
    html = re.sub(r"\{\{status:(\w+)\}\}", lambda m: status_icon(m.group(1)), html)
    html = re.sub(r"\{\{icon:([\w-]+)(?::([\w -]+))?\}\}", lambda m: icon(m.group(1), m.group(2) or "icon"), html)
    (OUT / path.name).write_text(html)
    print("wrote", OUT / path.name)


for p in sorted(SRC.glob("*.html")):
    if not p.name.startswith("_"):
        render(p)
