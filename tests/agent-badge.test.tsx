import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { agentBadge, KNOWN_AGENT_KINDS } from '../src/web/agentBadge';
import { AgentBadge } from '../src/web/components/AgentBadge';

describe('agentBadge', () => {
  test('既知の Agent は頭文字と色変数名を返す', () => {
    expect(agentBadge('claude')).toEqual({ letter: 'C', colorVar: '--agent-claude' });
    expect(agentBadge('codex')).toEqual({ letter: 'X', colorVar: '--agent-codex' });
  });
  test('未知の Agent は「?」の汎用バッジ', () => {
    expect(agentBadge('foo')).toEqual({ letter: '?', colorVar: '--agent-unknown' });
  });
  test('既知の Agent 同士で頭文字が衝突しない', () => {
    const letters = KNOWN_AGENT_KINDS.map((k) => agentBadge(k).letter);
    expect(new Set(letters).size).toBe(letters.length);
    expect(letters).not.toContain('?');
  });
  test('部品が描画される', () => {
    const h = renderToStaticMarkup(createElement(AgentBadge, { kind: 'zzz' }));
    expect(h).toContain('?');
    expect(h).toContain('var(--agent-unknown)');
  });
});
