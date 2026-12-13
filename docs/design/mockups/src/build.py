"""モックアップの組み立て: src/*.html の <!--ICONS--> と <!--SIDEBAR:...--> を差し込み、mockups/ に書き出す。

使い方: python3 build.py
SIDEBAR の書き方: <!--SIDEBAR:nav=tasks;task=A-->（nav は tasks/stats/workspaces/none、task は現在開いているタスクの記号）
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
}


def icon(name, cls="icon"):
    return f'<svg class="{cls}" aria-hidden="true"><use href="#i-{name}"/></svg>'


def status_icon(state):
    return f'<svg class="icon-sm s-{state}" aria-hidden="true"><use href="#{STATUS_ICON[state]}"/></svg>'


# サイドバーの「動いている Agent」（実行上限 6 なので最大 6 行）
LIVE = [
    ("attention", "A", "ログイン後のリダイレクトが二重になる"),
    ("waiting", "B", "請求書 PDF の日付書式を統一する"),
    ("working", "C", "API クライアントの再試行処理を1か所にまとめる"),
    ("working", "D", "検索 API の単体テストを追加"),
]


def sidebar(nav, task):
    def cur(on):
        return ' aria-current="page"' if on else ""

    def item(state, key, title):
        return f'<a class="side-task" href="task.html"{cur(task == key)} title="{title}">{status_icon(state)}<span class="t">{title}</span></a>'

    needs = "".join(item(*t) for t in LIVE if t[0] in ("attention", "waiting"))
    working = "".join(item(*t) for t in LIVE if t[0] == "working")
    slots = "".join('<i class="on"></i>' if i < len(LIVE) else "<i></i>" for i in range(6))
    return f"""<aside class="sidebar" aria-label="サイドバー">
  <div class="titlebar"><div class="traffic"><i></i><i></i><i></i></div>
    <div class="repo-switch"><span class="repo-mark">S</span><span>sample-app</span>{icon("chevron-down", "icon-sm muted")}</div>
    <button class="btn ghost icon-only" style="margin-left:auto" title="コマンド ⌘K" aria-label="コマンド">{icon("search")}</button>
  </div>
  <div class="side-body">
    <a class="btn primary md block new-task" href="new-task.html">{icon("plus")}New task<span class="kbd">C</span></a>
    <a class="nav-item" href="home.html"{cur(nav == "tasks")}>{icon("list-todo")}Tasks<span class="count num">9</span></a>
    <a class="nav-item" href="stats.html"{cur(nav == "stats")}>{icon("chart-column")}Stats</a>
    <a class="nav-item" href="#"{cur(nav == "workspaces")}>{icon("folder-git-2")}Workspaces<span class="count num">5</span></a>
    <div class="side-group">
      <div class="side-group-title"><span>要対応</span><span class="count-pill attn num">2</span></div>
      {needs}
    </div>
    <div class="side-group">
      <div class="side-group-title"><span>作業中</span><span class="count-pill num">2</span></div>
      {working}
    </div>
  </div>
  <div class="side-foot">
    <div>
      <div class="capacity"><span>Agent <span class="num">{len(LIVE)} / 6</span> 実行中</span><span class="num muted">今日 $2.30</span></div>
      <div class="capacity-bar" style="--slots:6">{slots}</div>
    </div>
    <div class="side-foot-row">
      <a class="nav-item" href="#" style="flex:1">{icon("settings")}Settings</a>
      <span class="kbds" title="ショートカット一覧"><span class="kbd">?</span></span>
    </div>
  </div>
</aside>"""


def render(path):
    html = path.read_text()
    html = html.replace("<!--ICONS-->", ICONS)

    def side(m):
        opts = dict(kv.split("=") for kv in m.group(1).split(";"))
        return sidebar(opts.get("nav", "none"), opts.get("task", ""))

    html = re.sub(r"<!--SIDEBAR:([^>]*)-->", side, html)
    html = re.sub(r"\{\{status:(\w+)\}\}", lambda m: status_icon(m.group(1)), html)
    html = re.sub(r"\{\{icon:([\w-]+)(?::([\w -]+))?\}\}", lambda m: icon(m.group(1), m.group(2) or "icon"), html)
    (OUT / path.name).write_text(html)
    print("wrote", OUT / path.name)


for p in sorted(SRC.glob("*.html")):
    render(p)
