/** 拡張子から Monaco の language を決める（構文色のため。未知は plaintext） */
const BY_EXT: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json: 'json', md: 'markdown', css: 'css', scss: 'scss', less: 'less',
  html: 'html', htm: 'html', yml: 'yaml', yaml: 'yaml', sh: 'shell', py: 'python',
  go: 'go', rs: 'rust', java: 'java', sql: 'sql', xml: 'xml',
};

export function languageFromPath(path: string | undefined): string {
  const p = path ?? '';
  const base = p.slice(p.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return 'plaintext';
  return BY_EXT[base.slice(dot + 1).toLowerCase()] ?? 'plaintext';
}
