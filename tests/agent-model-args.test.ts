import { describe, expect, test } from 'vitest';
import { AGENT_KIND_DEFAULTS, isValidModelName, modelArgs } from '../src/server/agentKinds';
import { buildLaunch } from '../src/server/agents';

const kindOf = (id: string) => AGENT_KIND_DEFAULTS.find((k) => k.id === id)!;
const launch = (id: string, prompt?: string, model?: string) => buildLaunch(kindOf(id), prompt, model);

test('CLI の既定モデル（model 未指定）ではモデル指定が起動引数に付かない', () => {
  expect(launch('claude', 'hi', undefined).args).toEqual(['hi']);
  expect(launch('claude', undefined, undefined).args.includes('--model')).toBe(false);
});

describe('モデル指定の引数化', () => {
  test('claude と aider は --model <m>', () => {
    expect(launch('claude', undefined, 'opus').args).toEqual(['--model', 'opus']);
    expect(launch('aider', undefined, 'gpt-4o').args).toEqual(['--model', 'gpt-4o']);
  });
  test('claude は指示文より前に --model が入る', () => {
    expect(launch('claude', 'hi', 'opus').args).toEqual(['--model', 'opus', 'hi']);
  });
  test('gemini と codex は -m <m>', () => {
    expect(launch('gemini', undefined, 'gemini-2.5-pro').args).toEqual(['-m', 'gemini-2.5-pro']);
    expect(launch('codex', undefined, 'gpt-5').args).toEqual(['-m', 'gpt-5']);
    expect(launch('gemini', 'hi', 'g').args).toEqual(['-m', 'g', '-i', 'hi']);
  });
  test('ollama は run <m>、モデル未指定の modelArgs は拒否される', () => {
    expect(launch('ollama', undefined, 'qwen2.5:7b').args).toEqual(['run', 'qwen2.5:7b']);
    expect(() => modelArgs(kindOf('ollama'), undefined)).toThrow(/モデル/);
  });
  test('モデル未指定の起動引数は従来と同じ', () => {
    for (const k of AGENT_KIND_DEFAULTS) expect(launch(k.id).args).toEqual(k.args);
    expect(launch('claude', 'hi').args).toEqual(['hi']);
    expect(launch('ollama').args).toEqual(['run', 'llama3']);
  });
  test('シェル特殊文字を含むモデル名は拒否される', () => {
    for (const bad of ['a;b', 'a b', '$(x)', '`x`', 'a|b', 'a&b', '-x', '', 'a\nb', '../x', 'a>b']) {
      expect(isValidModelName(bad), bad).toBe(false);
      expect(() => launch('claude', undefined, bad), bad).toThrow(/モデル名/);
    }
    expect(isValidModelName('claude-opus-4.1')).toBe(true);
    expect(isValidModelName('qwen2.5:7b')).toBe(true);
    expect(isValidModelName('openai/gpt-4o')).toBe(true);
  });
});
