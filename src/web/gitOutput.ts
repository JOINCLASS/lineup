// git の出力を表示前にパースして利用者向けの文言にする。素の行は画面に出さない

const UNMERGED = /^\*\s*Unmerged path\s+(.+)$/;
/** 行頭の * で始まる git の素の出力（error:・fatal: の行は詳細として従来どおり残す） */
const RAW_GIT = /^\*\s/;

/** 1 行を文言化する。git の素の行でなければ null（そのまま使う） */
function humanizeLine(line: string): string | null {
  const t = line.trim();
  const m = UNMERGED.exec(t);
  if (m) return `${m[1]} は競合したままです`;
  if (RAW_GIT.test(t)) return '';
  return null;
}

/** git の出力を利用者向けの文言に変える。通常の文は変えない。素の行は文言か、要点の一文に置き換える */
export function humanizeGitOutput(text: string): string {
  const out: string[] = [];
  let dropped = false;
  for (const line of text.split('\n')) {
    const h = humanizeLine(line);
    if (h === null) out.push(line);
    else if (h) out.push(h);
    else dropped = true;
  }
  if (dropped && out.length === 0) return 'git の操作を完了できませんでした';
  const hasUnmerged = out.some((l) => l.endsWith('は競合したままです'));
  if (dropped && hasUnmerged) out.unshift('競合が残っているため、続けられません');
  return out.join('\n');
}
