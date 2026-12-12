import { describe, expect, test } from 'vitest';
import { buildLaunch } from '../src/server/agents';
import { AGENT_KIND_DEFAULTS } from '../src/server/agentKinds';

const kind = (id: string, over: Record<string, unknown> = {}) => {
  const d = AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;
  return { ...d, installed: true, ...over } as never;
};

describe('buildLaunch', () => {
  test('claude の arg モードは指示文を引数に含み対話継続の形', () => {
    const l = buildLaunch(kind('claude'), 'hello');
    expect(l.command).toBe('claude');
    expect(l.args).toEqual(['hello']);
    expect(l.mode).toBe('arg');
    expect(l.args).not.toContain('-p');
    expect(l.args).not.toContain('--print');
  });
  test('gemini の arg モードは -i と指示文を含む', () => {
    const l = buildLaunch(kind('gemini'), 'hello');
    expect(l.args).toEqual(['-i', 'hello']);
  });
  test('メタ文字・改行・引用符が原文のまま 1 要素で渡る', () => {
    const p = 'a $(touch x); `id` "q" \'s\'\nline2 && rm -rf /';
    for (const id of ['claude', 'gemini']) {
      const l = buildLaunch(kind(id), p);
      expect(l.args.filter((a) => a === p)).toHaveLength(1);
    }
  });
  test('先頭が - の指示文がオプションと誤認されない', () => {
    const c = buildLaunch(kind('claude'), '--version');
    expect(c.args).toEqual(['--', '--version']);
    const g = buildLaunch(kind('gemini'), '-x foo');
    expect(g.args).toEqual(['--prompt-interactive=-x foo']);
  });
  test('対話が終了する形は採用されない', () => {
    const a = buildLaunch(kind('aider', { promptMode: 'arg' }), 'hi');
    expect(a.args.join(' ')).not.toMatch(/--message|-m\b/);
    expect(a.args).not.toContain('hi');
    expect(a.mode).toBe('ready');
    for (const id of ['claude', 'gemini', 'codex', 'aider']) {
      const l = buildLaunch(kind(id, { promptMode: 'arg' }), 'hi');
      expect(l.args).not.toContain('--message');
      expect(l.args).not.toContain('-p');
      expect(l.args).not.toContain('exec');
    }
  });
  test('ready / immediate では指示文が引数に含まれない', () => {
    for (const mode of ['ready', 'immediate']) {
      const l = buildLaunch(kind('claude', { promptMode: mode }), 'secret-prompt');
      expect(l.args.join(' ')).not.toContain('secret-prompt');
      expect(l.mode).toBe(mode);
    }
  });
  test('指示なしなら基本の引数のまま', () => {
    expect(buildLaunch(kind('claude'), undefined).args).toEqual([]);
  });
});
