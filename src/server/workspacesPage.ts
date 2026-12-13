// /workspaces はWorkspaceへのリンク一覧。JS の実行や API 応答を待たずに辿れるよう HTML に埋め込む
import type { Workspace } from './workspaces';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ROOT = /<div id="root">\s*<\/div>/;

export function embedWorkspaces(html: string, list: Workspace[]): string {
  const links = list.map((w) => `<li><a href="/workspaces/${encodeURIComponent(w.id)}">${esc(w.branch)}</a></li>`).join('');
  const data = JSON.stringify(list).replace(/</g, '\\u003c');
  const inject = `<div id="root"><ul class="ws-list">${links}</ul></div><script>window.__WORKSPACES__=${data}</script>`;
  return ROOT.test(html) ? html.replace(ROOT, () => inject) : html.replace('</body>', () => `${inject}</body>`);
}
