import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const OLD = '作業場';
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });

describe('用語統一（作業場 → Workspace）', () => {
  it('README.md と AGENTS.md に旧用語が残っていない', () => {
    for (const f of ['README.md', 'AGENTS.md']) expect(readFileSync(f, 'utf8'), f).not.toContain(OLD);
  });
  it('src/server と src/mcp に旧用語が残っていない（エラーメッセージ・MCP 説明文）', () => {
    for (const f of [...walk('src/server'), ...walk('src/mcp')]) expect(readFileSync(f, 'utf8'), f).not.toContain(OLD);
  });
});
