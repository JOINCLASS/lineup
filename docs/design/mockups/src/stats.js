// 架空の実績（モック用）。[種類, Agent, モデル, 件数, 完了, 検証した件数, 合格, Agent の平均分, 平均費用$（null は取れない）, 平均追加指示]
const DATA = [
  ['不具合修正', 'Claude Code', 'sonnet', 9, 8, 9, 8, 9, 0.31, 1.2],
  ['不具合修正', 'Claude Code', 'opus', 6, 5, 6, 5, 13, 0.74, 0.8],
  ['不具合修正', 'Codex CLI', 'gpt-5-codex', 4, 4, 4, 3, 8, 0.22, 1.5],
  ['不具合修正', 'Claude Code', 'haiku', 3, 3, 3, 2, 4, 0.05, 1.7],
  ['不具合修正', 'Gemini CLI', 'gemini-2.5-pro', 2, 2, 2, 2, 7, 0.12, 1.0],
  ['不具合修正', 'Gemini CLI', 'gemini-2.5-flash', 3, 3, 3, 3, 5, null, 0.7],
  ['機能追加', 'Claude Code', 'sonnet', 7, 6, 7, 6, 15, 0.46, 1.4],
  ['機能追加', 'Claude Code', 'opus', 5, 5, 5, 5, 19, 1.08, 0.6],
  ['機能追加', 'Codex CLI', 'gpt-5-codex', 3, 2, 3, 2, 12, 0.35, 2.0],
  ['リファクタ', 'Codex CLI', 'gpt-5-codex', 5, 5, 5, 5, 8, 0.21, 0.4],
  ['リファクタ', 'Claude Code', 'sonnet', 4, 3, 4, 3, 10, 0.29, 1.0],
  ['テスト追加', 'Gemini CLI', 'gemini-2.5-pro', 4, 4, 4, 4, 6, 0.10, 0.5],
  ['テスト追加', 'Claude Code', 'haiku', 3, 2, 3, 2, 4, 0.04, 1.3],
  ['ドキュメント', 'Claude Code', 'haiku', 6, 6, 2, 2, 3, 0.02, 0.2],
  ['調査', 'Aider', 'deepseek-chat', 2, 1, 0, 0, 18, 0.06, 2.5],
].map(([kind, agent, model, n, done, ver, pass, min, cost, extra]) => ({ kind, agent, model, n, done, ver, pass, min, cost, extra }));
const KINDS = ['不具合修正', '機能追加', 'リファクタ', 'テスト追加', '調査', 'ドキュメント'];
// 選んでいる種類（見本ごとに body の data-kind で決める。既定は件数のいちばん多い種類）
const KIND = document.body.dataset.kind || '不具合修正';
const MIN = 3, MIN_RATE = 0.8;
const pct = (v) => (v == null ? '—' : Math.round(v * 100) + '%');
const usd = (v) => (v == null ? '—' : '$' + v.toFixed(2));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rate = (r) => ({ comp: r.done / r.n, passR: r.ver ? r.pass / r.ver : null });
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const name = (r) => `<span class="agent"><b>${esc(r.agent)}</b><span class="secondary">· ${esc(r.model)}</span></span>`;
const mine = DATA.filter((r) => r.kind === KIND);

// 種類のチップ（件数つき）
document.getElementById('kinds').innerHTML = ['すべて', ...KINDS].map((k) => {
  const n = k === 'すべて' ? sum(DATA, (r) => r.n) : sum(DATA.filter((r) => r.kind === k), (r) => r.n);
  return `<button class="chip" aria-pressed="${k === KIND}">${esc(k)} <span class="n num">${n}</span></button>`;
}).join('');

// 上の数字（選んだ種類。費用は取れた分だけ足す）
const costRows = (rs) => rs.filter((r) => r.cost != null);
const totalCost = (rs) => sum(costRows(rs), (r) => r.n * r.cost);
const n = sum(mine, (r) => r.n), done = sum(mine, (r) => r.done), ver = sum(mine, (r) => r.ver), pass = sum(mine, (r) => r.pass);
const cost = totalCost(mine), passWithCost = sum(costRows(mine), (r) => r.pass);
const noCost = sum(mine.filter((r) => r.cost == null), (r) => r.n);
document.getElementById('summary').innerHTML = [
  ['タスク', `${n}<small>件</small>`, `全体 ${sum(DATA, (r) => r.n)} 件`],
  ['完了率', pct(done / n), `完了 ${done} · Discard ${n - done}`],
  ['検証合格率', pct(pass / ver), `合格 ${pass} / 検証 ${ver}`],
  ['費用の合計', usd(cost), `全体 ${usd(totalCost(DATA))}`],
  ['合格1件あたりの費用', usd(cost / passWithCost), noCost ? `費用が取れない ${noCost} 件を除く` : ''],
].map(([k, v, s]) => `<div class="metric"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${s}</div></div>`).join('');

// 推奨（statsRecommend.ts と同じ決め方）
function recommend(kind) {
  const rs = DATA.filter((r) => r.kind === kind);
  if (!rs.length) return { reason: '実績がありません' };
  const enough = rs.filter((r) => r.n >= MIN);
  if (!enough.length) return { reason: `件数不足（各 ${MIN} 件未満）` };
  const c = enough.filter((r) => r.cost != null && rate(r).comp >= MIN_RATE && rate(r).passR != null && rate(r).passR >= MIN_RATE);
  if (!c.length) return { reason: '基準を満たす組み合わせなし' };
  return { best: c.reduce((a, b) => (b.cost < a.cost ? b : a)) };
}
document.getElementById('rec').innerHTML =
  '<thead><tr><th>種類</th><th>推奨</th><th class="r">平均費用</th></tr></thead><tbody>' +
  KINDS.map((k) => {
    const x = recommend(k);
    const on = k === KIND ? ' class="rec"' : '';
    if (!x.best) return `<tr${on}><td class="kind-cell">${k}</td><td colspan="2" class="why">推奨なし · ${esc(x.reason)}</td></tr>`;
    const b = x.best;
    return `<tr${on}><td class="kind-cell">${k}</td><td>${name(b)}</td><td class="r">${usd(b.cost)}</td></tr>`;
  }).join('') + '</tbody>';
const best = recommend(KIND).best;

// 散布図（選んだ種類だけ。点に Agent · モデルと件数）。費用と検証の両方がある組み合わせだけ描ける
const plottable = mine.filter((r) => r.cost != null && r.ver);
const chartBox = document.querySelector('.chart');
if (plottable.length < 2) {
  const only = plottable[0] ?? mine[0];
  chartBox.outerHTML = `<div class="chart-empty" role="note"><b>比べる組み合わせが ${plottable.length} つだけです</b>
    <p>${esc(KIND)}で使ったのは ${esc(only.agent)} · ${esc(only.model)} だけです。別の Agent · モデルでも完了か Discard すると、ここに費用と合格率の図が出ます。数字は下の表で見られます。</p></div>`;
}
const svgEl = document.getElementById('chart');
if (svgEl) drawChart();
function drawChart() {
const W = svgEl.getBoundingClientRect().width, H = 276, L = 52, R = 24, T = 28, B = 44;
svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
const xMax = 0.8, yMin = 0.5, yMax = 1.04; // 上は 104% まで取り、点（半径 5）が枠に掛からないようにする
const sx = (v) => L + (v / xMax) * (W - L - R), sy = (v) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
// 名前の置き場所（実装では候補の4方向から重ならないものを選ぶ）
const PLACE = { sonnet: [10, -8, 'start'], opus: [-10, 16, 'end'], 'gpt-5-codex': [10, 4, 'start'], haiku: [10, 4, 'start'], 'gemini-2.5-pro': [10, 16, 'start'] };
let svg = '';
for (let y = yMin; y <= 1.0 + 1e-9; y += 0.1) svg += `<line x1="${L}" x2="${W - R}" y1="${sy(y)}" y2="${sy(y)}" stroke="#23252a"/><text class="axis" x="${L - 8}" y="${sy(y) + 4}" text-anchor="end">${Math.round(y * 100)}%</text>`;
for (let x = 0; x <= xMax + 1e-9; x += 0.2) svg += `<line x1="${sx(x)}" x2="${sx(x)}" y1="${T}" y2="${H - B}" stroke="#1c1e22"/><text class="axis" x="${sx(x)}" y="${H - B + 18}" text-anchor="middle">$${x.toFixed(2)}</text>`;
svg += `<text class="axis-title" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">1件あたりの平均費用（USD）</text>`;
svg += `<text class="axis-title" x="${L - 8}" y="${T - 14}" text-anchor="end">合格率</text>`;
svg += `<line x1="${L}" x2="${W - R}" y1="${sy(MIN_RATE)}" y2="${sy(MIN_RATE)}" stroke="#3b3e45" stroke-dasharray="4 4"/>`;
const skipped = [];
for (const r of mine) {
  if (r.cost == null || !r.ver) { skipped.push(`${r.agent} · ${r.model}（${r.n} 件）`); continue; }
  const x = sx(r.cost), y = sy(r.pass / r.ver), isBest = r === best, enough = r.n >= MIN;
  const col = isBest ? '#8ab0ff' : '#a8abb3';
  const [dx, dy, anchor] = PLACE[r.model] ?? [10, 4, 'start'];
  svg += `<circle cx="${x}" cy="${y}" r="5" fill="${enough ? col : '#131417'}" stroke="${col}" stroke-width="1.5"/>`;
  svg += `<text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}" class="${isBest ? 'lbl-rec' : ''}">${esc(r.agent)} · ${esc(r.model)} <tspan class="axis">${r.n}件${isBest ? ' · 推奨' : ''}</tspan></text>`;
}
svgEl.innerHTML = svg;
document.getElementById('chartNote').innerHTML = skipped.length ? `<span>費用が取れないため図に出せない: ${esc(skipped.join('、'))}</span>` : '';
}
document.getElementById('chartSub').textContent = `${KIND} · Agent · モデルごと`;

// 組み合わせごとの成績（選んだ種類）
document.getElementById('allTitle').innerHTML = `${KIND}の組み合わせ<span class="sub">完了または Discard したタスクを数えます。時間は Agent が動いていた時間</span>`;
document.getElementById('all').innerHTML =
  '<thead><tr><th>Agent · モデル</th><th class="r">件数</th><th class="r">完了率</th><th class="r">検証合格率</th><th class="r">平均時間</th><th class="r">追加の指示</th><th class="r">平均費用</th><th class="r">合格1件あたり</th></tr></thead><tbody>' +
  [...mine].sort((a, b) => (b === best) - (a === best) || b.n - a.n).map((r) => {
    const { comp, passR } = rate(r);
    const thin = r.n < MIN;
    const tags = (r === best ? ' <span class="badge accent">推奨</span>' : '') + (thin ? ' <span class="badge warn">実績不足</span>' : '') + (r.cost == null ? ' <span class="badge">費用不明</span>' : '');
    const passCell = passR == null ? '<span class="muted">未実行</span>'
      : `<span class="bar">${pct(passR)}<i><b class="${passR < MIN_RATE ? 'low' : ''}" style="width:${passR * 100}%"></b></i></span>`;
    return `<tr class="${thin ? 'thin' : ''}">
      <td><span class="agent">${name(r)}${tags}</span></td>
      <td class="r">${r.n}</td><td class="r">${pct(comp)}</td><td class="r">${passCell}</td>
      <td class="r">${r.min}分</td><td class="r">${r.extra.toFixed(1)}</td><td class="r">${usd(r.cost)}</td>
      <td class="r">${r.pass && r.cost != null ? usd((r.n * r.cost) / r.pass) : '—'}</td></tr>`;
  }).join('') + '</tbody>';
