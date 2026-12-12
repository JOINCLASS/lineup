import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_KIND_DEFAULTS } from '../src/server/agentKinds';
import { stripAnsi } from '../src/server/agents';

const load = (name: string) => stripAnsi(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));
const kind = (id: string) => AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;
const re = (src: string | undefined) => new RegExp(src ?? '(?!)');

describe('実出力 fixture に対する判定', () => {
  it('claude の ready fixture が readyPattern に一致する', () => {
    expect(re(kind('claude').readyPattern).test(load('claude-ready.txt'))).toBe(true);
  });
  it('claude の idle fixture が idlePattern に一致する', () => {
    expect(re(kind('claude').idlePattern).test(load('claude-idle.txt'))).toBe(true);
  });
  it('gemini の ready fixture が readyPattern に一致する', () => {
    expect(re(kind('gemini').readyPattern).test(load('gemini-ready.txt'))).toBe(true);
  });
  it('gemini の idle fixture が idlePattern に一致する', () => {
    expect(re(kind('gemini').idlePattern).test(load('gemini-idle.txt'))).toBe(true);
  });
  it('処理中を示す出力は idlePattern に一致しない', () => {
    expect(re(kind('claude').idlePattern).test(load('claude-busy.txt'))).toBe(false);
    expect(re(kind('gemini').idlePattern).test(load('gemini-busy.txt'))).toBe(false);
  });
});
