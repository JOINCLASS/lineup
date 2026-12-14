/**
 * 構造の約束（設計書 14 章）の表データと、見本 HTML・実画面の HTML の両方に使える判定。
 * jsdom を使わず、小さな HTML 解析で class と入れ子だけを調べる。
 */
export interface Node {
  tag: string;
  classes: string[];
  attrs: Record<string, string>;
  children: Node[];
  parent: Node | null;
  text: string;
}

const VOID = new Set(['meta', 'link', 'br', 'hr', 'img', 'input', 'use', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'source']);

export function parseHtml(html: string): Node {
  const root: Node = { tag: '#root', classes: [], attrs: {}, children: [], parent: null, text: '' };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[4] !== undefined) { cur.text += m[4]; continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let n: Node | null = cur;
      while (n && n.tag !== tag) n = n.parent;
      if (n?.parent) cur = n.parent;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g)) attrs[a[1]] = a[2] ?? a[3] ?? '';
    const node: Node = { tag, classes: (attrs.class ?? attrs.classname ?? '').split(/\s+/).filter(Boolean), attrs, children: [], parent: cur, text: '' };
    cur.children.push(node);
    if (!VOID.has(tag) && !m[3].trimEnd().endsWith('/')) cur = node;
  }
  return root;
}

const all = (n: Node): Node[] => n.children.flatMap((c) => [c, ...all(c)]);

/** 「.a > .b + .c .d」形式（class の連結・`>`・`+`・子孫）だけを扱う */
type Step = { tag?: string; classes: string[]; combinator: ' ' | '>' | '+' };
function steps(sel: string): Step[] {
  const toks = sel.replace(/\s*([>+])\s*/g, ' $1 ').trim().split(/\s+/);
  const out: Step[] = [];
  let comb: Step['combinator'] = ' ';
  for (const t of toks) {
    if (t === '>' || t === '+') { comb = t; continue; }
    const [head, ...cls] = t.split('.');
    out.push({ tag: head || undefined, classes: cls, combinator: comb });
    comb = ' ';
  }
  return out;
}
const has = (n: Node, s: Step) => (!s.tag || n.tag === s.tag) && s.classes.every((c) => n.classes.includes(c));
const prevSibling = (n: Node) => {
  const i = n.parent?.children.indexOf(n) ?? -1;
  return i > 0 ? n.parent!.children[i - 1] : null;
};

function matches(n: Node, ss: Step[], i: number): boolean {
  if (!has(n, ss[i])) return false;
  if (i === 0) return true;
  const comb = ss[i].combinator;
  if (comb === '>') return !!n.parent && n.parent.tag !== '#root' && matches(n.parent, ss, i - 1);
  if (comb === '+') {
    const p = prevSibling(n);
    return !!p && matches(p, ss, i - 1);
  }
  for (let a = n.parent; a && a.tag !== '#root'; a = a.parent) if (matches(a, ss, i - 1)) return true;
  return false;
}

export function select(root: Node, sel: string): Node[] {
  const ss = steps(sel);
  return all(root).filter((n) => matches(n, ss, ss.length - 1));
}

export interface Rule { selector: string; min?: number; max?: number }

/** 設計書 14 章の表（class と入れ子で検証できるもの）。画面名 → 必ずあるもの */
export const CONTRACT: Record<string, Rule[]> = {
  左の欄: [
    { selector: '.sidebar > .titlebar > .repo-switch', min: 1 },
    { selector: '.sidebar .new-task.btn.primary', min: 1, max: 1 },
    { selector: '.sidebar .primary', max: 1 },
    { selector: '.side-foot .capacity-bar > i', min: 1 },
  ],
  // ホーム（設計書 14 章 Tasks）。承認待ちのときは page-head と home-compose の間に .band.approval が入るため、隣接は問わない
  Tasks: [
    { selector: '.main > .page-head', min: 1 },
    { selector: '.main > .home-compose > .composer', min: 1, max: 1 },
    { selector: '.home-compose > .composer > .composer-input + .composer-bar', min: 1 },
    { selector: '.composer-bar > .opt.kind', min: 1 },
    { selector: '.composer-bar > .opt', min: 3 },
    { selector: '.composer-bar > .composer-send', min: 1, max: 1 },
    { selector: '.page-body > .list-head + .group-head + .row', min: 1 },
    { selector: '.row > .cell.agent > b', min: 1 },
    { selector: '.main > .list-foot', min: 1, max: 1 },
  ],
  全体: [
    { selector: '.app > .sidebar + .main', min: 1 },
    { selector: '.main > .page-head', min: 1 },
  ],
};
/** タスク画面（設計書 14 章）。状態ごとに足すもの: Diff と Terminal は Discard 済みには無い */
export const TASK_RULES = (state: string): Rule[] => [
  { selector: '.main > .page-head > .crumb > .here.title-edit', min: 1, max: 1 },
  { selector: '.page-head > .status', min: 1, max: 1 },
  { selector: '.page-head > .head-actions', min: 1, max: 1 },
  { selector: '.main > .task-grid > .info', min: 1, max: 1 },
  { selector: '.task-grid > .work', min: 1, max: 1 },
  { selector: '.info .figures > .figure', min: 4, max: 4 },
  { selector: '.info .sec-title', min: 3 },
  ...(state === 'attention' || state === 'conflict' || state === 'discarded' ? [{ selector: `.main > .band.${state} > .acts`, min: 1, max: 1 }] : [{ selector: '.main > .band', max: 0 }]),
  ...(state === 'discarded'
    ? [{ selector: '.work .diff-pane', max: 0 }]
    : [
        { selector: '.work > .diff-pane > .pane-head', min: 1, max: 1 },
        { selector: '.work > .term > .pane-head', min: 1, max: 1 },
        { selector: '.work > .term > .composer.reply > .composer-input', min: 1, max: 1 },
        { selector: '.term > .composer.reply > .composer-bar', min: 1, max: 1 },
      ]),
];

/** 見本・実画面のどちらにも共通で当てる項目（全画面の表） */
export const COMMON_RULES: Rule[] = [...CONTRACT['左の欄'], ...CONTRACT['全体']];

export function violations(html: string, rules: Rule[]): string[] {
  const root = parseHtml(html);
  const bad: string[] = [];
  for (const r of rules) {
    const n = select(root, r.selector).length;
    if (n < (r.min ?? 0) || n > (r.max ?? Infinity)) bad.push(`${r.selector}: ${n} 件（${r.min ?? 0}〜${r.max ?? '∞'}）`);
  }
  return bad;
}
