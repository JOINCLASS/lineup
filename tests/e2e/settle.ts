// e2e 共通: 固定時間の待ちの代わりに、画面が落ち着くのを条件で待つ。
// 「通信中の fetch/XHR が 0 件」「フォントの読み込み済み」「DOM の変化が quietMs 続けて無い」がそろうまで待つ。
// 負荷が高くて描画が遅いときは自然に長く待ち、軽いときは固定待ちより早く終わる。
import type { Page, Request } from 'playwright-core';

const inflight = new WeakMap<Page, Set<Request>>();

/** ページの通信中の fetch/XHR を数え始める。goto より前に呼ぶ（何度呼んでもよい） */
export function trackRequests(page: Page): Set<Request> {
  const known = inflight.get(page);
  if (known) return known;
  const set = new Set<Request>();
  page.on('request', (r) => {
    if (r.resourceType() === 'fetch' || r.resourceType() === 'xhr') set.add(r);
  });
  page.on('requestfinished', (r) => set.delete(r));
  page.on('requestfailed', (r) => set.delete(r));
  inflight.set(page, set);
  return set;
}

// ページ内で動かす。tsx（scripts/screenshots.ts）が関数に足す __name がページに無いので、文字列にして渡す
const waitQuiet = `(quietMs, left) => new Promise((resolve) => {
  const start = performance.now();
  let last = start;
  const mo = new MutationObserver(() => { last = performance.now(); });
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const tick = () => {
    const now = performance.now();
    if (now - last >= quietMs || now - start > left) { mo.disconnect(); resolve(); return; }
    setTimeout(tick, Math.max(16, quietMs - (now - last)));
  };
  document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(tick)));
})`;

/** 画面が落ち着くまで待つ。maxMs を過ぎたら（常に動く画面など）そのまま進む */
export async function settle(page: Page, { quietMs = 200, maxMs = 15_000 } = {}): Promise<void> {
  const pending = trackRequests(page);
  const end = Date.now() + maxMs;
  for (;;) {
    while (pending.size > 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    const left = Math.max(0, end - Date.now());
    await page.evaluate(`(${waitQuiet})(${quietMs}, ${left})`);
    if (pending.size === 0 || Date.now() >= end) return;
  }
}
