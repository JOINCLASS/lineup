import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const OLD = '作業場';
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });

describe('名称（Lineup）', () => {
  it('package.json の name と productName が Lineup 系である', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.name).toBe('lineup');
    expect(pkg.build.productName).toBe('Lineup');
  });
  it('index.html の title が Lineup である', () => {
    expect(readFileSync('src/web/index.html', 'utf8')).toContain('<title>Lineup</title>');
  });
  it('「AI Workbench」が src・index.html・README.md・AGENTS.md に残っていない', () => {
    const files = [...walk('src'), 'src/web/index.html', 'README.md', 'README.ja.md', 'AGENTS.md'];
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toContain('AI Workbench');
  });
});

describe('用語統一（作業場 → Workspace）', () => {
  it('README.md と AGENTS.md に旧用語が残っていない', () => {
    for (const f of ['README.md', 'README.ja.md', 'AGENTS.md']) expect(readFileSync(f, 'utf8'), f).not.toContain(OLD);
  });
  it('src/server と src/mcp に旧用語が残っていない（エラーメッセージ・MCP 説明文）', () => {
    for (const f of [...walk('src/server'), ...walk('src/mcp')]) expect(readFileSync(f, 'utf8'), f).not.toContain(OLD);
  });
});
