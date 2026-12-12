import { describe, expect, test } from 'vitest';
import { AGENT_KIND_DEFAULTS, PROMPT_MODES, defaultPromptMode, validateKindSettings } from '../src/server/agentKinds';
import { loadConfig } from '../src/server/config';

describe('agent kinds 既定値表', () => {
  test('全 AgentKind が有効な promptMode を持つ', () => {
    expect(AGENT_KIND_DEFAULTS.length).toBeGreaterThan(0);
    for (const k of AGENT_KIND_DEFAULTS) expect(PROMPT_MODES).toContain(k.promptMode);
    const { kinds } = loadConfig('/nonexistent-repo-for-test');
    for (const k of kinds) expect(PROMPT_MODES).toContain(k.promptMode);
  });
  test('未知の promptMode を拒否する', () => {
    const r = validateKindSettings({ promptMode: 'bogus' });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/promptMode/);
    expect(validateKindSettings({ promptMode: 'ready' }).ok).toBe(true);
  });
  test('不正な正規表現の readyPattern を拒否する', () => {
    const r = validateKindSettings({ readyPattern: '(' });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/readyPattern/);
    expect(validateKindSettings({ readyPattern: '>\\s*$', idlePattern: '(' }).ok).toBe(false);
    expect(validateKindSettings({ readyPattern: '>\\s*$' }).ok).toBe(true);
  });
  test('擬似エージェント種別の既定は immediate である', () => {
    expect(defaultPromptMode('fake')).toBe('immediate');
    expect(defaultPromptMode('some-custom-pseudo')).toBe('immediate');
  });
});
