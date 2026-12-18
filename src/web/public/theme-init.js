// 初回描画前に data-theme と color-scheme を決める（head 内の同期スクリプト。CSP が inline を許さないので外部ファイル）
(function () {
  var pref = 'system';
  try { var v = localStorage.getItem('lineup.theme'); if (v === 'light' || v === 'dark' || v === 'system') pref = v; } catch (e) {}
  var t = pref;
  if (pref === 'system') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  var el = document.documentElement;
  el.setAttribute('data-theme', t);
  el.style.colorScheme = t;
})();
